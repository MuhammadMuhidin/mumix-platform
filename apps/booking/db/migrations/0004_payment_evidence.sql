CREATE TABLE operator_evidence (
 tenant_id uuid NOT NULL, id uuid NOT NULL DEFAULT gen_random_uuid(), booking_id uuid NOT NULL,
 object_key text NOT NULL UNIQUE, actor_id uuid NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
 PRIMARY KEY(tenant_id,id), UNIQUE(tenant_id,id,booking_id),
 FOREIGN KEY(tenant_id,booking_id) REFERENCES bookings(tenant_id,id),
 FOREIGN KEY(tenant_id,actor_id) REFERENCES accounts(tenant_id,id)
);
ALTER TABLE ledger ADD COLUMN evidence_id uuid;
ALTER TABLE ledger ADD FOREIGN KEY(tenant_id,evidence_id,booking_id) REFERENCES operator_evidence(tenant_id,id,booking_id);
ALTER TABLE ledger ADD UNIQUE(tenant_id,evidence_id);
ALTER TABLE ledger ADD CHECK(kind<>'refund' OR evidence_id IS NOT NULL);
ALTER TABLE payment_proofs ADD COLUMN content_sha text;
ALTER TABLE payment_proofs ADD COLUMN upload_key text;
CREATE UNIQUE INDEX unique_proof_upload ON payment_proofs(tenant_id,booking_id,upload_key) WHERE upload_key IS NOT NULL;
