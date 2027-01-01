"use client";

import { useAdminVM } from "./viewmodels/useAdminVM";
import { AdminView } from "./views/AdminView";

export function AdminScreen() {
  return <AdminView vm={useAdminVM()} />;
}
