"""Snapshot-level data and reference checks, evaluated without returning customer data."""
import hashlib
import json
import tempfile
from pathlib import Path

def identifier(name):
    if not isinstance(name, str) or "\x00" in name:
        raise ValueError("Invalid SQL identifier")
    return '"' + name.replace('"', '""') + '"'

def fingerprint(query, stream_query, scratch):
    """Compare all public table row multisets using streamed SHA-256 row hashes.

    A hash alone does not establish a business invariant. Also compare schema
    constraint validity, sequence state and explicit financial/object checks.
    """
    names = json.loads(query("""SELECT COALESCE(json_agg(relname ORDER BY relname),'[]'::json)
        FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p') AND NOT c.relispartition"""))
    if not names:
        raise ValueError("No business tables found")
    result = {}
    for name in names:
        table = "public." + identifier(name)
        sql = ("COPY (SELECT encode(sha256(convert_to(to_jsonb(t)::text,'UTF8')),'hex') "
               "FROM " + table + " AS t ORDER BY 1) TO STDOUT")
        with tempfile.TemporaryFile(dir=scratch) as stream:
            stream_query(sql, stream)
            stream.seek(0)
            result[name] = hashlib.file_digest(stream, "sha256").hexdigest()
    result["_constraints"] = hashlib.sha256(query("""SELECT COALESCE(json_agg(x ORDER BY x::text),'[]'::json)
        FROM (SELECT conrelid::regclass::text AS relation,conname,convalidated,
                     pg_get_constraintdef(oid) AS definition
              FROM pg_constraint WHERE connamespace='public'::regnamespace) x""").encode()).hexdigest()
    result["_sequences"] = hashlib.sha256(query("""SELECT COALESCE(json_agg(x ORDER BY x::text),'[]'::json)
        FROM (SELECT sequencename,last_value FROM pg_sequences WHERE schemaname='public') x""").encode()).hexdigest()
    return result

def references(product, query, inventory):
    if product == "cash":
        if query("SELECT to_regclass('public.payment_integrity')"):
            if query("SELECT count(*) FROM payment_integrity WHERE allocation_mismatch OR invoice_mismatch OR ledger_mismatch OR reversal_mismatch") != "0":
                raise ValueError("Cash payment integrity check failed")
        for table, prefix, flag in (("receipts", "receipts", "stored"), ("payment_proofs", "proofs", "ready")):
            if query("SELECT to_regclass('public." + table + "')"):
                rows = query("SELECT digest || '  ' || tenant_id || '/" + prefix + "/' || id FROM " + table + " WHERE " + flag)
                if not set(rows.splitlines()) <= {value + "  " + key for key, value in inventory.items()}:
                    raise ValueError("Cash object reference mismatch")
        return
    if product == "order":
        refs = query("SELECT photo_key FROM public.menu_items WHERE photo_key IS NOT NULL")
    elif product == "booking":
        # All referenced assets, including inactive/historical QRIS.
        refs = query("SELECT object_key FROM public.payment_proofs UNION SELECT object_key FROM public.operator_evidence UNION SELECT object_key FROM public.media_assets")
        # Historical records may predate content_sha; compare all known digests.
        proof = query("SELECT content_sha || '  ' || object_key FROM public.payment_proofs WHERE content_sha IS NOT NULL")
        if not set(proof.splitlines()) <= {value + "  " + key for key, value in inventory.items()}:
            raise ValueError("Booking proof checksum mismatch")
    else:
        raise ValueError("No product reference checker")
    if not set(refs.splitlines()) <= set(inventory):
        raise ValueError("Missing referenced object")
