"use client";
import { useApi } from "@/lib/hooks";
import { PageHeader } from "@/components/layout";
import { Empty, Loading } from "@/components/ui";
import { StreamCard } from "@/components/StreamCard";

export default function LiveList() {
  const { data, loading } = useApi<any[]>("/streams");
  if (loading) return <Loading />;
  return (
    <div>
      <PageHeader title="Live & upcoming" subtitle="Shows happening now and coming up. Follow sellers to get a heads-up when they go live." />
      {data?.length ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:gap-4 lg:grid-cols-5">
          {data.map((s) => (
            <StreamCard key={s.id} s={s} />
          ))}
        </div>
      ) : (
        <Empty title="No shows scheduled" />
      )}
    </div>
  );
}
