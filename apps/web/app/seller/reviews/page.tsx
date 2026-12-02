"use client";
import { useMe } from "@/lib/hooks";
import { ReviewList } from "@/components/Reviews";

export default function SellerReviews() {
  const { me } = useMe();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="font-display text-2xl font-bold sm:text-3xl">Reviews</h1>
        <p className="text-sm text-muted">What buyers say about your products. Answer publicly to thank them or make things right.</p>
      </div>
      {me?.seller && <ReviewList path="/seller/reviews" sellerId={me.seller.id} showProduct empty="No reviews yet. Buyers can rate an order once it ships." />}
    </div>
  );
}
