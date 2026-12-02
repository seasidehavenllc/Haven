import { ProfileView } from "../u/[handle]";
import { useMe } from "@/lib/hooks";
import { Loading } from "@/components/ui";

/** The Profile tab: your own profile (posts, shop, videos). Settings and orders open from the side menu and Dashboard. */
export default function MyProfile() {
  const { me } = useMe();
  if (!me) return <Loading />;
  return <ProfileView key={me.user.handle} handle={me.user.handle} ownTab />;
}
