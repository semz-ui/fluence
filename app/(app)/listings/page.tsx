import { auth } from "@clerk/nextjs/server";
import { MyListingsScreen } from "@/features/tools/MyListingsScreen";

export const metadata = { title: "My listings · LendLoop" };

export default async function ListingsPage() {
  await auth.protect();
  return <MyListingsScreen />;
}
