import { DEFECT_EXAMPLES, GOOD_EXAMPLES, type GuideExample } from "@/lib/guide";

export default function GuiaPage() {
  return (
    <div className="space-y-10">
      <div>
        <h1 className="text-xl font-semibold text-zinc-50">Gabarito de classificação</h1>
        <p className="mt-1 text-sm text-zinc-400">
          Consulte estes exemplos sempre que bater a dúvida. Regra de bolso: se você vê qualquer um dos defeitos
          abaixo, arraste para a <strong className="text-rose-400">direita</strong>.
        </p>
      </div>

      <Section
        title="Sem defeito"
        hint="swipe ← · salva 0"
        tone="emerald"
        items={GOOD_EXAMPLES}
      />
      <Section
        title="Com defeito (defeitos comuns)"
        hint="swipe → · salva 1"
        tone="rose"
        items={DEFECT_EXAMPLES}
      />
    </div>
  );
}

function Section({
  title,
  hint,
  tone,
  items,
}: {
  title: string;
  hint: string;
  tone: "emerald" | "rose";
  items: GuideExample[];
}) {
  const accent = tone === "emerald" ? "border-emerald-500 text-emerald-400" : "border-rose-500 text-rose-400";
  return (
    <section>
      <div className={`mb-4 flex items-baseline gap-3 border-l-4 pl-3 ${accent}`}>
        <h2 className="text-lg font-semibold">{title}</h2>
        <span className="text-xs text-zinc-500">{hint}</span>
      </div>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        {items.map((item) => (
          <figure key={item.src} className="overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900">
            {/* eslint-disable-next-line @next/next/no-img-element -- galeria estática simples */}
            <img src={item.src} alt={item.title} className="aspect-square w-full object-cover" />
            <figcaption className="p-3">
              <p className="text-sm font-medium text-zinc-100">{item.title}</p>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">{item.description}</p>
            </figcaption>
          </figure>
        ))}
      </div>
    </section>
  );
}
