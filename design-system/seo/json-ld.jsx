import { serializeJsonLd } from "./schema.mjs";

export default function JsonLd({ data }) {
  if (!data) return null;
  return (
    <script type="application/ld+json">
      {serializeJsonLd(data)}
    </script>
  );
}
