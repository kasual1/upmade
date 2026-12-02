import { Routes } from '@angular/router';
import { userResolver } from './resolvers/user.resolver';
import { Editor } from './components/editor';

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: Editor, resolve: { user: userResolver } },
  // The agentic variant: the same editor with the chat box. It must come before ':workspaceId'.
  { path: 'agentic', pathMatch: 'full', component: Editor, resolve: { user: userResolver }, data: { agentic: true } },
  { path: 'agentic/:workspaceId', component: Editor, resolve: { user: userResolver }, data: { agentic: true } },
  { path: ':workspaceId', component: Editor, resolve: { user: userResolver } },
  { path: '**', redirectTo: '' },
];
