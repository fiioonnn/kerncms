import { redirect } from "next/navigation";

export default function TrashPage() {
  redirect("/website?tab=trash");
}
