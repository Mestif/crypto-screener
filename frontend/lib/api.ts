export const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:8080";

export async function getReadiness(): Promise<{ status: string }> {
  const response = await fetch(`${apiBaseUrl}/readyz`, {
    cache: "no-store"
  });

  if (!response.ok) {
    throw new Error(`readiness check failed: ${response.status}`);
  }

  return response.json();
}
