export interface Item {
  text: string;
  done: boolean;
  order: number;
}

export interface Checklist {
  data: { title: string; items: { [id: string]: Item } };
  actions: { add_items: { input: { texts: string[] }; output: { added: number } } };
  exports: 'txt';
}
