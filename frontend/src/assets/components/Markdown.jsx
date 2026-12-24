import { Fragment } from "react";

// Rendu Markdown minimal et sûr (aucun HTML brut) ; les images sont activées uniquement pour les descriptions produit.
const SAFE_URL = /^(https?:\/\/|mailto:|tel:|\/)/i;
const SAFE_IMAGE_URL = /^(https?:\/\/|\/(?!\/))/i;

export function resolveImageUrl(url, apiBase = import.meta.env.VITE_API_URL ?? "") {
  if (!url.startsWith("/v1/files/") || !apiBase) return url;
  return new URL(url, apiBase).href;
}

function inline(text, keyBase, allowImages = false) {
  const out = [];
  const re = /(!\[([^\]]*)\]\(([^)\s]+)\)|\*\*([^*]+)\*\*|\*([^*]+)\*|\[([^\]]+)\]\(([^)\s]+)\))/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const key = `${keyBase}-${i++}`;
    if (m[1]) {
      if (allowImages && SAFE_IMAGE_URL.test(m[3])) {
        out.push(<img key={key} src={resolveImageUrl(m[3])} alt={m[2]} loading="lazy" decoding="async" className="my-0 block h-auto w-full rounded-none border-0" />);
      } else out.push(m[1]);
    } else if (m[4]) out.push(<strong key={key}>{m[4]}</strong>);
    else if (m[5]) out.push(<em key={key}>{m[5]}</em>);
    else if (SAFE_URL.test(m[7])) out.push(<a key={key} href={m[7]} className="text-link underline" {...(m[7].startsWith("/") ? {} : { target: "_blank", rel: "noopener noreferrer" })}>{m[6]}</a>);
    else out.push(m[6]);
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

/** Un paragraphe Markdown rendu en ligne (gras, italique, liens sûrs), sans style de couleur : hérite du parent. */
export function MarkdownInline({ text }) {
  return text.split("\n").map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `i${j}`)}</Fragment>);
}

export default function Markdown({ source, allowImages = false }) {
  const rawBlocks = source.replace(/\r/g, "").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const blocks = [];
  for (const markdown of rawBlocks) {
    const lines = markdown.split("\n").map((line) => line.trim());
    const images = allowImages ? lines.map((line) => line.match(/^!\[([^\]]*)\]\(([^)\s]+)\)$/)) : [];
    if (images.length && images.every((image) => image && SAFE_IMAGE_URL.test(image[2]))) {
      const previous = blocks[blocks.length - 1];
      if (previous?.images) previous.images.push(...images.map((image) => ({ alt: image[1], url: image[2] })));
      else blocks.push({ images: images.map((image) => ({ alt: image[1], url: image[2] })) });
    } else blocks.push({ markdown });
  }
  return (
    <div className="space-y-4 text-[16px] leading-relaxed text-gray-800">
      {blocks.map((block, i) => {
        if (block.images) {
          return (
            <div key={i} className="space-y-0">
              {block.images.map((image, j) => (
                <img key={j} src={resolveImageUrl(image.url)} alt={image.alt} loading="lazy" decoding="async" className="block h-auto w-full rounded-none border-0" />
              ))}
            </div>
          );
        }
        const b = block.markdown;
        const h = b.match(/^(#{1,3})\s+(.+)$/);
        if (h) {
          const Tag = h[1].length === 1 ? "h2" : h[1].length === 2 ? "h2" : "h3";
          return <Tag key={i} className={Tag === "h2" ? "pt-2 text-[24px] font-bold" : "pt-1 text-[19px] font-bold"}>{inline(h[2], `h${i}`, allowImages)}</Tag>;
        }
        const lines = b.split("\n");
        if (lines.every((l) => /^[-*]\s+/.test(l))) {
          return <ul key={i} className="list-disc space-y-1 pl-6">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^[-*]\s+/, ""), `u${i}-${j}`, allowImages)}</li>)}</ul>;
        }
        if (lines.every((l) => /^\d+[.)]\s+/.test(l))) {
          return <ol key={i} className="list-decimal space-y-1 pl-6">{lines.map((l, j) => <li key={j}>{inline(l.replace(/^\d+[.)]\s+/, ""), `o${i}-${j}`, allowImages)}</li>)}</ol>;
        }
        return <p key={i}>{lines.map((l, j) => <Fragment key={j}>{j > 0 && <br />}{inline(l, `p${i}-${j}`, allowImages)}</Fragment>)}</p>;
      })}
    </div>
  );
}
