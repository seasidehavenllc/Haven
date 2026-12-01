-- Studio product photos for voice/quick listings: give every existing plan that can scan products the new
-- PRODUCT_PHOTO feature once. (The seed only adds plans that are missing, so it can't change existing ones.)
UPDATE "AiPlan"
SET "features" = array_append("features", 'PRODUCT_PHOTO')
WHERE 'PRODUCT_SCAN' = ANY("features") AND NOT ('PRODUCT_PHOTO' = ANY("features"));
