BEGIN;
SET LOCAL ROLE order_control;
DO $$
DECLARE first_id uuid; second_id uuid;
BEGIN
 INSERT INTO plans(name,duration_days,price,regular_price,featured)
 VALUES('Pricing fixture A',365,649000,828000,true) RETURNING id INTO first_id;
 INSERT INTO plans(name,duration_days,price)
 VALUES('Pricing fixture B',30,69000) RETURNING id INTO second_id;
 IF NOT EXISTS (SELECT 1 FROM plans WHERE id=second_id AND regular_price IS NULL AND NOT featured AND price=69000) THEN
  RAISE EXCEPTION 'Optional price defaults changed';
 END IF;
 BEGIN
  UPDATE plans SET regular_price=price WHERE id=second_id;
  RAISE EXCEPTION 'Accepted equal reference price';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE plans SET regular_price=price-1 WHERE id=second_id;
  RAISE EXCEPTION 'Accepted lower reference price';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE plans SET featured=true WHERE id=second_id;
  RAISE EXCEPTION 'Accepted two active featured plans';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 UPDATE plans SET active=false,featured=false WHERE id=first_id;
 UPDATE plans SET featured=true,regular_price=99000 WHERE id=second_id;
 UPDATE plans SET regular_price=NULL WHERE id=second_id;
 IF NOT EXISTS (SELECT 1 FROM plans WHERE id=second_id AND featured AND regular_price IS NULL AND price=69000) THEN
  RAISE EXCEPTION 'Price clearing changed sale price';
 END IF;
END $$;
ROLLBACK;
