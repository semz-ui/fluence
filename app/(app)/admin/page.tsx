import { auth } from "@clerk/nextjs/server";
import { fetchQuery } from "convex/nextjs";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { api } from "@/convex/_generated/api";
import { AdminScreen } from "@/features/admin/AdminScreen";
import { getConvexServerToken } from "@/lib/convexServerToken";

export const metadata = { title: "Admin · LendLoop" };

/**
 * Two locks: this page 404s for non-admins (so the page isn't even revealed),
 * and every admin function checks the role in Convex. The page check is UX;
 * the Convex check is the one that protects data.
 */
export default async function AdminPage() {
  const session = await auth.protect();
  const token = await getConvexServerToken(session);
  if (token === undefined) notFound();
  // fetchQuery uses randomness internally; with cacheComponents it must run at request time.
  await connection();
  const me = await fetchQuery(api.presentation.users.me, {}, { token });
  if (me?.role !== "admin") notFound();
  return <AdminScreen />;
}
