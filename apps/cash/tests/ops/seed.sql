BEGIN;
INSERT INTO accounts(email,role) VALUES('drill@example.invalid','CUSTOMER') RETURNING id AS actor \gset
INSERT INTO tenants(owner_id) VALUES(:'actor') RETURNING id AS tenant \gset
SELECT set_config('cash.actor', :'actor', true), set_config('cash.request',gen_random_uuid()::text,true);
INSERT INTO ledger_entries(id,tenant_id,actor_id,effective_on,kind,direction,amount,note)
VALUES(gen_random_uuid(),:'tenant',:'actor',CURRENT_DATE,'OPENING','INCOME',9007199254740993,'Fixture restore');
COMMIT;
