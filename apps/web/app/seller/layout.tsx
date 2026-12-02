"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { useMe } from "@/lib/hooks";
import { Loading } from "@/components/ui";
import { Avatar, SectionLayout, type NavItem } from "@/components/layout";

const tabs: NavItem[] = [
  { key: "/seller", label: "Overview", icon: "grid" },
  { key: "/seller/scan", label: "Scan to sell", icon: "camera" },
  { key: "/seller/products", label: "Products", icon: "tag" },
  { key: "/seller/streams", label: "Live studio", icon: "live" },
  { key: "/seller/orders", label: "Orders", icon: "receipt" },
  { key: "/seller/shipping", label: "Shipping", icon: "truck" },
  { key: "/seller/earnings", label: "Earnings", icon: "wallet" },
  { key: "/seller/reviews", label: "Reviews", icon: "star" },
  { key: "/seller/ai-agents", label: "AI salespeople", icon: "bot" },
  { key: "/seller/ai", label: "AI plan & credits", icon: "sparkle" },
].map((t) => ({ ...t, href: t.key }) as NavItem);

export default function SellerLayout({ children }: { children: React.ReactNode }) {
  const { me, ready } = useMe();
  const router = useRouter();
  const path = usePathname();
  useEffect(() => {
    if (ready && !me) router.push("/login?next=/seller");
    // Only approved sellers get the dashboard; everyone else sees their application on /sell.
    else if (ready && me && !me.canSell) router.push("/sell");
  }, [ready, me, router]);
  if (!ready || !me?.seller || !me.canSell) return <Loading />;
  const active = [...tabs].reverse().find((t) => (t.key === "/seller" ? path === t.key : path === t.key || path.startsWith(`${t.key}/`)))?.key ?? "/seller";
  const header = (
    <div className="flex items-center gap-3 lg:px-1">
      <Avatar src={me.user.avatarUrl} name={me.seller.businessName} size={40} />
      <div className="min-w-0">
        <div className="truncate font-display font-bold">{me.seller.businessName}</div>
        {me.seller.storefront && (
          <Link href={`/store/${me.seller.storefront.slug}`} className="text-xs font-semibold text-brand-light hover:underline">
            View storefront
          </Link>
        )}
      </div>
    </div>
  );
  return (
    <SectionLayout items={tabs} active={active} header={header}>
      {children}
    </SectionLayout>
  );
}
