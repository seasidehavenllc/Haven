-- Store directory map: a city-level pin for each seller's ship-from city.
ALTER TABLE "SellerShippingProfile" ADD COLUMN "geoLat" DOUBLE PRECISION;
ALTER TABLE "SellerShippingProfile" ADD COLUMN "geoLng" DOUBLE PRECISION;
ALTER TABLE "SellerShippingProfile" ADD COLUMN "geoKey" TEXT;
