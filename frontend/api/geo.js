// Tells the site which country the visitor is in. Vercel works this out from the
// IP address and adds it as a header; the IP itself is not read, stored or returned.
export function GET(request) {
  return Response.json(
    { country: request.headers.get('x-vercel-ip-country') || null },
    { headers: { 'Cache-Control': 'private, no-store' } }
  );
}
