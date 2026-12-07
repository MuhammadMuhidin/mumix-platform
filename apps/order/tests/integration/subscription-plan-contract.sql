BEGIN;
SET LOCAL ROLE order_control;
DO $$
DECLARE annual uuid; monthly uuid;
BEGIN
 INSERT INTO plans(name,duration_days,price,regular_price,featured)
 VALUES('Annual fixture',365,649000,828000,true) RETURNING id INTO annual;
 INSERT INTO plans(name,duration_days,price)
 VALUES('Monthly fixture',30,69000) RETURNING id INTO monthly;
 IF NOT EXISTS(SELECT 1 FROM plans WHERE id=monthly AND regular_price IS NULL AND NOT featured AND price=69000) THEN
  RAISE EXCEPTION 'Optional presentation fields are not neutral';
 END IF;
 BEGIN
  UPDATE plans SET regular_price=69000 WHERE id=monthly;
  RAISE EXCEPTION 'Equal reference price accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE plans SET regular_price=68999 WHERE id=monthly;
  RAISE EXCEPTION 'Lower reference price accepted';
 EXCEPTION WHEN check_violation THEN NULL;
 END;
 BEGIN
  UPDATE plans SET featured=true WHERE id=monthly;
  RAISE EXCEPTION 'Multiple active featured plans accepted';
 EXCEPTION WHEN unique_violation THEN NULL;
 END;
 UPDATE plans SET active=false,featured=false WHERE id=annual;
 UPDATE plans SET featured=true,regular_price=99000 WHERE id=monthly;
 UPDATE plans SET regular_price=NULL WHERE id=monthly;
 IF NOT EXISTS(SELECT 1 FROM plans WHERE id=monthly AND featured AND regular_price IS NULL AND price=69000) THEN
  RAISE EXCEPTION 'Presentation changed stored sale price';
 END IF;
END $$;
ROLLBACK;
