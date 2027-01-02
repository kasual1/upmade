import type { DocumentData } from "@upmade/widget-document";

export const INVITATION: DocumentData = {
  pages: {
    p1: {
      order: 1,
      width: 148,
      height: 210,
      elements: {
        band: { kind: "rect", order: 1, x: 0, y: 0, width: 148, height: 70, fill: "#fde68a" },
        title: { kind: "text", order: 2, x: 14, y: 24, width: 120, height: 14, text: "Summer party", fontSize: 30, bold: true },
        date: { kind: "text", order: 3, x: 14, y: 42, width: 120, height: 8, text: "12 July, from 3 pm", fontSize: 14 },
        text: {
          kind: "text",
          order: 4,
          x: 14,
          y: 84,
          width: 120,
          height: 24,
          text: "Join us in the garden for music, games and cake.\nPlease tell us by 1 July if you are coming.",
          fontSize: 12,
        },
      },
    },
  },
};

export const SHOPPING_LIST = {
  A1: "Item",
  B1: "Amount",
  C1: "Price",
  D1: "Sum",
  A2: "Lemonade",
  B2: 12,
  C2: 1.5,
  D2: "=B2*C2",
  A3: "Cake",
  B3: 3,
  C3: 14,
  D3: "=B3*C3",
  A4: "Paper plates",
  B4: 40,
  C4: 0.1,
  D4: "=B4*C4",
  A5: "Total",
  D5: "=SUM(D2:D4)",
};

export const BUDGET = {
  A1: "Item",
  B1: "Planned",
  C1: "Spent",
  A2: "Design",
  B2: 250,
  C2: 240,
  A3: "Printing",
  B3: 180,
  C3: 195,
  A4: "Envelopes",
  B4: 45,
  C4: 38,
  A5: "Label sheets",
  B5: 24,
  C5: 24,
  A6: "Postage",
  B6: 310,
  C6: 0,
};
