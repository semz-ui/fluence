import { auth } from "@clerk/nextjs/server";
import { MyRequestsScreen } from "@/features/loans/MyRequestsScreen";

export const metadata = { title: "My requests · LendLoop" };

export default async function RequestsPage() {
  await auth.protect();
  return <MyRequestsScreen />;
}
