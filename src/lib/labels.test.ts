import { describe, expect, it } from "vitest";
import { finalClass, labelsCsv } from "./labels";

describe("finalClass", () => {
  it("sem votos → null", () => {
    expect(finalClass([null, null, null])).toBeNull();
  });

  it("1 voto: o próprio voto", () => {
    expect(finalClass([0, null, null])).toBe(0);
    expect(finalClass([null, 1, null])).toBe(1);
  });

  it("2 votos: iguais mantêm, diferentes → 1", () => {
    expect(finalClass([0, 0, null])).toBe(0);
    expect(finalClass([1, null, 1])).toBe(1);
    expect(finalClass([0, 1, null])).toBe(1);
    expect(finalClass([null, 1, 0])).toBe(1);
  });

  it("3 votos: maioria", () => {
    expect(finalClass([0, 0, 0])).toBe(0);
    expect(finalClass([0, 0, 1])).toBe(0);
    expect(finalClass([1, 0, 0])).toBe(0);
    expect(finalClass([1, 1, 0])).toBe(1);
    expect(finalClass([0, 1, 1])).toBe(1);
    expect(finalClass([1, 1, 1])).toBe(1);
  });
});

describe("labelsCsv", () => {
  it("cabeçalho exato, votos ausentes como NaN, imagens sem voto fora", () => {
    const csv = labelsCsv([
      { filename: "a.png", userA_vote: 0, userB_vote: 1, userC_vote: null },
      { filename: "b.png", userA_vote: null, userB_vote: null, userC_vote: null },
      { filename: "c.png", userA_vote: 0, userB_vote: 0, userC_vote: 1 },
      { filename: "d,1.png", userA_vote: null, userB_vote: null, userC_vote: 0 },
    ]);
    expect(csv).toBe(
      'nome da imagem,voto1,voto2,voto3,classe\na.png,0,1,NaN,1\nc.png,0,0,1,0\n"d,1.png",NaN,NaN,0,0\n',
    );
  });
});
