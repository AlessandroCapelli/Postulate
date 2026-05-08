import { Routes } from '@angular/router';

export const routes: Routes = [
  { path: '', loadComponent: () => import('./features/list/list.page').then(m => m.ListPage) },
  { path: 'job/:id', loadComponent: () => import('./features/detail/detail.page').then(m => m.DetailPage) },
  { path: '**', redirectTo: '' },
];
