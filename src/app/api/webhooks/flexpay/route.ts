import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error:
        "Webhook FlexPay non intégré. Aucun endpoint ou mécanisme de signature n'a été confirmé.",
    },
    { status: 501 },
  );
}
