import { NotebookLoading } from "@/components/posts/notebook-loading";

/** The category page's single loading boundary (no inner Suspense). */
export default function CategoryLoading() {
  return (
    <NotebookLoading text="داریم صفحه‌های این دسته رو ورق می‌زنیم…" />
  );
}
