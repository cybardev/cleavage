export async function handleAvatar(request, env) {
  const r2Key = new URL(request.url).pathname.slice(1);
  const object = await env.AVATARS.get(r2Key);
  if (!object) return new Response("Not Found.", { status: 404 });

  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("cache-control", "public, max-age=31536000, immutable");
  return new Response(object.body, { headers });
}
