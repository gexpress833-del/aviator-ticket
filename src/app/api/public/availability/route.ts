import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "Cette ressource publique n’est plus disponible." },
    {
      status: 404,
      headers: { "Cache-Control": "no-store, max-age=0" },
    },
  );
}
