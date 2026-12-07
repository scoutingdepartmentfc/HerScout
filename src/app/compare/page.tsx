import { redirect } from "next/navigation";

// "Comparison" is now the Compare view inside The Lab (old links keep their query string)
export default function CompareRedirect({ searchParams }: { searchParams: Record<string, string | string[] | undefined> }) {
  const q = new URLSearchParams();
  q.set("view", "compare");
  for (const [k, v] of Object.entries(searchParams)) if (typeof v === "string") q.set(k, v);
  redirect(`/lab?${q.toString()}`);
}
