import { Routes } from '@angular/router';
import { Home } from './pages/home/home';
import { About } from './pages/about/about';
import { Contact } from './pages/contact/contact';
import { Faq } from './pages/faq/faq';
import { Signin } from './pages/signin/signin';
import { SystemLayout } from './system-layout/system-layout';

export const routes: Routes = [
    {
        path: '',
        component: SystemLayout,
        children: [
            { path: '', component: Home },
            { path: 'about', component: About },
            { path: 'contact', component: Contact },
            { path: 'faq', component: Faq },
            { path: 'signin', component: Signin }
        ]

    }
];
