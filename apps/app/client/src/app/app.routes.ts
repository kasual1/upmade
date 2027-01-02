import { Routes } from '@angular/router';
import { userResolver } from './resolvers/user.resolver';
import { widgetsResolver } from './resolvers/widgets.resolver';
import { Editor } from './components/editor';

const resolve = { user: userResolver, widgets: widgetsResolver };

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: Editor, resolve },
  // The agentic variant: the same editor with the chat box. It must come before ':workspaceId'.
  { path: 'agentic', pathMatch: 'full', component: Editor, resolve, data: { agentic: true } },
  { path: 'agentic/:workspaceId', component: Editor, resolve, data: { agentic: true } },
  { path: ':workspaceId', component: Editor, resolve },
  { path: '**', redirectTo: '' },
];
