/**
 * Gabarito visual da aba "Revisar/Guia".
 *
 * Para usar fotos reais: coloque os arquivos em `public/guia/` e troque o `src`
 * abaixo (ex.: "/guia/boa_01.jpg"). As imagens .svg que vêm no projeto são
 * apenas ilustrações provisórias.
 */
export interface GuideExample {
  src: string;
  title: string;
  description: string;
}

export const GOOD_EXAMPLES: GuideExample[] = [
  {
    src: "/guia/boa-01.svg",
    title: "Peça íntegra",
    description: "Superfície uniforme, bordas contínuas, todos os furos presentes.",
  },
  {
    src: "/guia/boa-02.svg",
    title: "Variação de iluminação",
    description: "Reflexo ou sombra da câmera NÃO é defeito. Na dúvida, compare com a peça ao lado.",
  },
  {
    src: "/guia/boa-03.svg",
    title: "Marca de processo normal",
    description: "Textura/linhas uniformes de usinagem ou lixamento em toda a peça são aceitáveis.",
  },
];

export const DEFECT_EXAMPLES: GuideExample[] = [
  {
    src: "/guia/defeito-risco.svg",
    title: "Risco / arranhão",
    description: "Linha isolada que corta a textura da superfície.",
  },
  {
    src: "/guia/defeito-trinca.svg",
    title: "Trinca",
    description: "Fissura irregular, geralmente partindo de uma borda ou furo.",
  },
  {
    src: "/guia/defeito-lascado.svg",
    title: "Borda lascada",
    description: "Falta de material no contorno da peça.",
  },
  {
    src: "/guia/defeito-mancha.svg",
    title: "Mancha / contaminação",
    description: "Região com cor diferente que não some com mudança de ângulo.",
  },
];
