import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { mockFilterInterceptor } from './app/mock-filter.interceptor';

bootstrapApplication(App, {
  providers: [provideHttpClient(withInterceptors([mockFilterInterceptor]))],
}).catch((error: unknown) => console.error(error));
