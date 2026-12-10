import { NextResponse } from "next/server";
import {
  isAdminLoginConfigured,
  isValidAdminCredentials,
  setAdminSessionOnResponse,
} from "@/lib/admin/session";

export async function POST(request: Request) {
  let body: { username?: string; password?: string };

  try {
    body = (await request.json()) as { username?: string; password?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const username = body.username?.trim() ?? "";
  const password = body.password ?? "";

  if (!isAdminLoginConfigured()) {
    return NextResponse.json(
      { error: "Admin login is not configured. Set ADMIN_PASSWORD and SESSION_SECRET." },
      { status: 503 }
    );
  }

  if (!isValidAdminCredentials(username, password)) {
    return NextResponse.json(
      { error: "Invalid username or password." },
      { status: 401 }
    );
  }

  const response = NextResponse.json({ ok: true });
  setAdminSessionOnResponse(response, username);
  return response;
}
