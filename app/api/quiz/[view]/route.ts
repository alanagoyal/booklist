import { getCatalog } from "@/utils/catalog-server";

export const dynamic = "force-static";
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ view: "books" }, { view: "people" }];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ view: string }> },
) {
  const { view } = await params;
  if (view !== "books" && view !== "people") {
    return Response.json({ error: "Unknown picker" }, { status: 404 });
  }

  const catalog = await getCatalog(view);
  return Response.json(catalog.view === "books"
    ? catalog.rows.map(({ id, title, author }) => ({ id, title, author }))
    : catalog.rows.map(({ id, full_name, type }) => ({ id, full_name, type })));
}
