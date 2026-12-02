-- Old evidence and ledger rows stay intact. A simple operator-confirmed refund uses a distinct method.
ALTER TABLE ledger DROP CONSTRAINT ledger_check;
ALTER TABLE ledger ADD CONSTRAINT ledger_refund_evidence_check CHECK (kind<>'refund' OR evidence_id IS NOT NULL OR method='manual');
