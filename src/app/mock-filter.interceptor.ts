import { HttpEvent, HttpInterceptorFn, HttpResponse } from '@angular/common/http';
import { Observable } from 'rxjs';

type DistrictRecord = {
  name: string;
  totalLicenses: number;
};

type MockDistrictResponse = {
  selectedDistrict: string;
  summary: {
    totalLicenses: number;
  };
  items: DistrictRecord[];
};

const ALL_DISTRICTS: DistrictRecord[] = [
  { name: 'Bhopal', totalLicenses: 1200 },
  { name: 'Indore', totalLicenses: 980 },
  { name: 'Jabalpur', totalLicenses: 760 },
];

const DELAY_BY_DISTRICT: Record<string, number> = {
  Bhopal: 2000,
  Jabalpur: 1200,
  all: 800,
  Indore: 400,
};

let nextRequestId = 1;

function buildResponse(district: string): MockDistrictResponse {
  if (district === 'all') {
    return {
      selectedDistrict: 'all',
      summary: { totalLicenses: 2940 },
      items: ALL_DISTRICTS,
    };
  }

  const items = ALL_DISTRICTS.filter((item) => item.name === district);
  const totalLicenses = items.reduce((sum, item) => sum + item.totalLicenses, 0);

  return {
    selectedDistrict: district,
    summary: { totalLicenses },
    items,
  };
}

function delayForDistrict(district: string): number {
  return DELAY_BY_DISTRICT[district] ?? 600;
}

export const mockFilterInterceptor: HttpInterceptorFn = (req, next) => {
  const url = new URL(req.url, 'http://localhost');
  if (url.pathname !== '/mock-filtered-licenses') {
    return next(req);
  }

  const district =
    url.searchParams.get('district') ?? req.params.get('district') ?? 'all';
  const requestId = nextRequestId++;
  const startedAt = Date.now();
  const delayMs = delayForDistrict(district);
  const label = `[Test C] request #${requestId} ${req.method} ${url.pathname}?district=${district}`;

  console.log(`${label} start (${delayMs}ms delay)`);

  return new Observable<HttpEvent<MockDistrictResponse>>((observer) => {
    let completed = false;
    const timeoutId = setTimeout(() => {
      completed = true;
      const elapsedMs = Date.now() - startedAt;
      console.log(`${label} completion (${elapsedMs}ms)`);

      observer.next(
        new HttpResponse({
          status: 200,
          url: req.urlWithParams,
          body: buildResponse(district),
        }),
      );
      observer.complete();
    }, delayMs);

    return () => {
      clearTimeout(timeoutId);
      if (!completed) {
        const elapsedMs = Date.now() - startedAt;
        console.log(`${label} cancellation (${elapsedMs}ms)`);
      }
    };
  });
};
