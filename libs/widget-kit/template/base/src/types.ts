export interface Item {
  text: string;
  done: boolean;
  order: number;
}

/** What the definition, the code in the iframe and the app share. */
export interface WidgetTypes {
  data: { title: string; items: { [id: string]: Item } };
  actions: { add_items: { input: { texts: string[] }; output: { added: number } } };
  exports: 'txt';
}
