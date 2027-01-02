import type { UpmadeChatTool } from '@upmade/angular-editor';

/** A real app asks its backend. */
const CUSTOMERS = [
  ['Anna Berg', '12 Main Street', 'Springfield 62704'],
  ['Ben Lowe', '3 Park Lane', 'Riverside 92501'],
  ['Carla Diaz', '48 Harbor Road', 'Portland 97205'],
  ['Daniel Cho', '7 Elm Court', 'Madison 53703'],
  ['Emma Novak', '210 Lake View', 'Burlington 05401'],
  ['Farid Rahimi', '19 Mill Street', 'Salem 97301'],
  ['Grace Otieno', '85 Cedar Avenue', 'Fairview 37062'],
  ['Hugo Martin', '6 Station Road', 'Milton 17847'],
  ['Ines Costa', '33 Garden Row', 'Clayton 27520'],
  ['Jonas Weber', '140 Hill Street', 'Ashland 97520'],
  ['Kim Tran', '27 Orchard Way', 'Georgetown 78626'],
  ['Liam Murphy', '9 Bridge Street', 'Lexington 40507'],
  ['Maya Singh', '52 Sunset Drive', 'Franklin 37064'],
  ['Noah Fischer', '311 Oak Avenue', 'Greenville 29601'],
  ['Olivia Brown', '4 Market Square', 'Bristol 37620'],
  ['Pablo Ruiz', '76 River Street', 'Dover 19901'],
  ['Quinn Parker', '15 Church Lane', 'Oxford 38655'],
  ['Rosa Bianchi', '98 Forest Road', 'Arlington 76010'],
  ['Samir Haddad', '23 Union Street', 'Manchester 03101'],
  ['Tess de Vries', '61 Canal Street', 'Hudson 12534'],
  ['Uma Patel', '8 Willow Close', 'Newport 02840'],
].map(([name, street, city]) => ({ name, street, city }));

/** A tool of the app: gives the model the customers' addresses. The session offers it next to the canvas tools. */
export const listCustomersTool: UpmadeChatTool = {
  name: 'list_customers',
  description: 'Returns the names and addresses of all customers.',
  inputSchema: { type: 'object', properties: {} },
  run: async () => JSON.stringify({ customers: CUSTOMERS }),
};
