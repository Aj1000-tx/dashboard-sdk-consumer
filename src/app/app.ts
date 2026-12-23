import { Component, DestroyRef, OnInit, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { EMPTY, Subject, catchError, switchMap } from 'rxjs';
import {
  DashboardDataOrchestratorService,
  DashboardDataSourceError,
  DashboardFilters,
  DashboardRenderer,
  type DashboardConfig,
  type DashboardData,
  type DashboardDataSourceDefinition,
  type DashboardFilter,
  type DashboardFilterValues,
} from 'dashboard-sdk';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [DashboardRenderer, DashboardFilters],
  template: `
    <main class="page">
      <h1>Installed Dashboard SDK demo</h1>
      <uds-dashboard-renderer [config]="config" [data]="data" />

      <section class="orchestrator-check" aria-labelledby="orchestrator-check-heading">
        <div class="orchestrator-check__header">
          <h2 id="orchestrator-check-heading">Multi-Source Orchestrator Check (Test B)</h2>
          <button type="button" (click)="loadOrchestratorData()">Retry</button>
        </div>

        <p class="orchestrator-check__sources">
          Sources: <code>summary</code> (/mock-summary.json, <code>responsePath: "result"</code>)
          &amp; <code>districts</code> (/mock-districts.json)
        </p>

        @if (orchestratorLoading()) {
          <p role="status">Loading multi-source mock data...</p>
        } @else if (orchestratorError(); as error) {
          <p class="orchestrator-check__error" role="alert">{{ error }}</p>
        } @else if (orchestratorData()) {
          <p class="orchestrator-check__status" role="status">
            Combined 2 sources successfully —
            <code>summary.totalLicenses</code>: {{ combinedTotalLicenses() }},
            <code>districts</code> count: {{ combinedDistrictCount() }}
          </p>
          <pre class="orchestrator-check__json">{{ combinedDataJson() }}</pre>
        }
      </section>

      <section class="orchestrator-check" aria-labelledby="filter-check-heading">
        <div class="orchestrator-check__header">
          <h2 id="filter-check-heading">Filter-to-API Integration Check (Test C)</h2>
          <button type="button" (click)="reloadTestC()">Reload current filter</button>
        </div>

        <p class="orchestrator-check__sources">
          Source: <code>licenses</code> (/mock-filtered-licenses) with
          <code>filterBindings</code> mapping <code>district</code> to query param
          <code>district</code>. Uses <code>Subject</code> + <code>switchMap</code> (latest wins).
        </p>

        <uds-dashboard-filters
          [filters]="testCFilters"
          [values]="testCFilterValues()"
          (filtersChange)="onTestCFiltersChange($event)"
        />

        <p class="orchestrator-check__sources">
          Selected district: <code>{{ testCSelectedDistrict() }}</code>
        </p>

        @if (testCLoading()) {
          <p role="status">Loading filtered mock data...</p>
        } @else if (testCError(); as error) {
          <p class="orchestrator-check__error" role="alert">{{ error }}</p>
        } @else if (testCData()) {
          <p class="orchestrator-check__status" role="status">
            Filtered request completed —
            <code>summary.totalLicenses</code>: {{ testCTotalLicenses() }},
            <code>districts</code> count: {{ testCDistrictCount() }}
          </p>
          <pre class="orchestrator-check__json">{{ testCDataJson() }}</pre>
        }
      </section>

      <section class="orchestrator-check" aria-labelledby="real-api-check-heading">
        <div class="orchestrator-check__header">
          <h2 id="real-api-check-heading">Real FastAPI Integration (Test D)</h2>
          <button type="button" (click)="reloadTestD()">Retry current request</button>
        </div>

        <p class="orchestrator-check__sources">
          Source: <code>licenses</code> (<code>http://127.0.0.1:8001/api/licenses</code>) with
          <code>filterBindings</code> mapping <code>district</code> to query param
          <code>district</code>. Uses <code>Subject</code> + <code>switchMap</code> (latest wins).
        </p>

        <uds-dashboard-filters
          [filters]="testDFilters"
          [values]="testDFilterValues()"
          (filtersChange)="onTestDFiltersChange($event)"
        />

        <p class="orchestrator-check__sources">
          Selected district: <code>{{ testDSelectedDistrict() }}</code>
        </p>

        @if (testDLoading()) {
          <p role="status">Loading real API data...</p>
        } @else if (testDError(); as error) {
          <p class="orchestrator-check__error" role="alert">{{ error }}</p>
        } @else if (testDData()) {
          <p class="orchestrator-check__status" role="status">
            Real API request completed —
            <code>summary.totalLicenses</code>: {{ testDTotalLicenses() }},
            <code>districts</code> count: {{ testDDistrictCount() }}
          </p>
          <pre class="orchestrator-check__json">{{ testDDataJson() }}</pre>
        }
      </section>
    </main>
  `,
  styles: [
    `
      .page {
        box-sizing: border-box;
        max-width: 72rem;
        margin: 0 auto;
        padding: 2rem;
        font-family: system-ui, sans-serif;
      }

      h1 {
        margin: 0 0 1.5rem;
      }

      .orchestrator-check {
        margin-top: 2rem;
        padding: 1rem 1.25rem;
        border: 1px solid #cbd5e1;
        border-radius: 0.5rem;
        background: #f8fafc;
      }

      .orchestrator-check__header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 1rem;
      }

      .orchestrator-check h2 {
        margin: 0;
        font-size: 1.1rem;
      }

      .orchestrator-check__sources {
        margin: 0.5rem 0;
        color: #475569;
        font-size: 0.9rem;
      }

      .orchestrator-check__status {
        margin: 0.5rem 0;
        color: #166534;
        font-weight: 500;
      }

      .orchestrator-check__error {
        margin: 0.5rem 0;
        color: #991b1b;
        font-weight: 500;
      }

      .orchestrator-check__json {
        margin: 0.5rem 0 0;
        padding: 0.75rem;
        border: 1px solid #e2e8f0;
        border-radius: 0.375rem;
        background: #ffffff;
        overflow-x: auto;
        font-size: 0.85rem;
      }
    `,
  ],
})
export class App implements OnInit {
  private readonly orchestrator = inject(DashboardDataOrchestratorService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly testCFilterChanges$ = new Subject<DashboardFilterValues>();
  private readonly testDFilterChanges$ = new Subject<DashboardFilterValues>();

  readonly config: DashboardConfig = {
    title: 'Separate Angular Consumer',
    description: 'A statistic card and a bar chart rendered from configuration.',
    theme: { mode: 'light' },
    layout: {
      columns: 1,
      gap: '1rem',
      breakpoints: {
        medium: { minWidth: 768, columns: 4 },
      },
    },
    widgets: [
      {
        id: 'total-licenses',
        type: 'statistic-card',
        title: 'Total Licenses',
        binding: { value: 'summary.totalLicenses' },
        layout: { columnSpan: 1 },
      },
      {
        id: 'licenses-by-district',
        type: 'bar-chart',
        title: 'Licenses by District',
        binding: {
          labels: 'districts.name',
          values: 'districts.totalLicenses',
        },
        layout: { columnSpan: 3 },
      },
    ],
  };

  readonly data: DashboardData = {
    summary: { totalLicenses: 2180 },
    districts: [
      { name: 'Bhopal', totalLicenses: 1200 },
      { name: 'Indore', totalLicenses: 980 },
      { name: 'Jabalpur', totalLicenses: 760 },
    ],
  };

  readonly orchestratorConfig: DashboardDataSourceDefinition = {
    dataSources: [
      {
        id: 'summary',
        request: {
          url: '/mock-summary.json',
          method: 'GET',
          responsePath: 'result',
        },
      },
      {
        id: 'districts',
        request: {
          url: '/mock-districts.json',
          method: 'GET',
        },
      },
    ],
    dataMappings: [
      {
        targetPath: 'summary.totalLicenses',
        sourceId: 'summary',
        sourcePath: 'totals.licenses',
      },
      {
        targetPath: 'districts',
        sourceId: 'districts',
        sourcePath: 'items',
      },
    ],
  };

  readonly testCFilters: DashboardFilter[] = [
    {
      key: 'district',
      label: 'District',
      type: 'dropdown',
      options: [
        { label: 'All Districts', value: 'all' },
        { label: 'Bhopal', value: 'Bhopal' },
        { label: 'Indore', value: 'Indore' },
        { label: 'Jabalpur', value: 'Jabalpur' },
      ],
      placeholder: 'Select district',
    },
  ];

  readonly testCConfig: DashboardDataSourceDefinition = {
    dataSources: [
      {
        id: 'licenses',
        request: {
          url: '/mock-filtered-licenses',
          method: 'GET',
        },
        filterBindings: [
          {
            filterKey: 'district',
            target: 'query',
            paramName: 'district',
          },
        ],
      },
    ],
    dataMappings: [
      {
        targetPath: 'summary.totalLicenses',
        sourceId: 'licenses',
        sourcePath: 'summary.totalLicenses',
      },
      {
        targetPath: 'summary.selectedDistrict',
        sourceId: 'licenses',
        sourcePath: 'selectedDistrict',
      },
      {
        targetPath: 'districts',
        sourceId: 'licenses',
        sourcePath: 'items',
      },
    ],
  };

  readonly testDFilters: DashboardFilter[] = [
    {
      key: 'district',
      label: 'District',
      type: 'dropdown',
      options: [
        { label: 'All Districts', value: 'all' },
        { label: 'Bhopal', value: 'Bhopal' },
        { label: 'Indore', value: 'Indore' },
        { label: 'Jabalpur', value: 'Jabalpur' },
      ],
      placeholder: 'Select district',
    },
  ];

  readonly testDConfig: DashboardDataSourceDefinition = {
    dataSources: [
      {
        id: 'licenses',
        request: {
          url: 'http://127.0.0.1:8001/api/licenses',
          method: 'GET',
        },
        filterBindings: [
          {
            filterKey: 'district',
            target: 'query',
            paramName: 'district',
          },
        ],
      },
    ],
    dataMappings: [
      {
        targetPath: 'summary.totalLicenses',
        sourceId: 'licenses',
        sourcePath: 'summary.totalLicenses',
      },
      {
        targetPath: 'summary.selectedDistrict',
        sourceId: 'licenses',
        sourcePath: 'selectedDistrict',
      },
      {
        targetPath: 'districts',
        sourceId: 'licenses',
        sourcePath: 'items',
      },
    ],
  };

  readonly orchestratorLoading = signal(true);
  readonly orchestratorError = signal<string | null>(null);
  readonly orchestratorData = signal<DashboardData | null>(null);

  readonly testCFilterValues = signal<DashboardFilterValues>({ district: 'all' });
  readonly testCLoading = signal(true);
  readonly testCError = signal<string | null>(null);
  readonly testCData = signal<DashboardData | null>(null);

  readonly testDFilterValues = signal<DashboardFilterValues>({ district: 'all' });
  readonly testDLoading = signal(true);
  readonly testDError = signal<string | null>(null);
  readonly testDData = signal<DashboardData | null>(null);

  readonly combinedDataJson = computed(() =>
    JSON.stringify(this.orchestratorData(), null, 2),
  );

  readonly combinedTotalLicenses = computed(() => {
    const summary = this.orchestratorData()?.['summary'];
    if (typeof summary === 'object' && summary !== null && 'totalLicenses' in summary) {
      return String((summary as Record<string, unknown>)['totalLicenses']);
    }
    return 'missing';
  });

  readonly combinedDistrictCount = computed(() => {
    const districts = this.orchestratorData()?.['districts'];
    return Array.isArray(districts) ? districts.length : 0;
  });

  readonly testCSelectedDistrict = computed(() => {
    const value = this.testCFilterValues()['district'];
    return typeof value === 'string' ? value : 'all';
  });

  readonly testCDataJson = computed(() => JSON.stringify(this.testCData(), null, 2));

  readonly testCTotalLicenses = computed(() => {
    const summary = this.testCData()?.['summary'];
    if (typeof summary === 'object' && summary !== null && 'totalLicenses' in summary) {
      return String((summary as Record<string, unknown>)['totalLicenses']);
    }
    return 'missing';
  });

  readonly testCDistrictCount = computed(() => {
    const districts = this.testCData()?.['districts'];
    return Array.isArray(districts) ? districts.length : 0;
  });

  readonly testDSelectedDistrict = computed(() => {
    const value = this.testDFilterValues()['district'];
    return typeof value === 'string' ? value : 'all';
  });

  readonly testDDataJson = computed(() => JSON.stringify(this.testDData(), null, 2));

  readonly testDTotalLicenses = computed(() => {
    const summary = this.testDData()?.['summary'];
    if (typeof summary === 'object' && summary !== null && 'totalLicenses' in summary) {
      return String((summary as Record<string, unknown>)['totalLicenses']);
    }
    return 'missing';
  });

  readonly testDDistrictCount = computed(() => {
    const districts = this.testDData()?.['districts'];
    return Array.isArray(districts) ? districts.length : 0;
  });

  ngOnInit(): void {
    this.loadOrchestratorData();
    this.setupTestC();
    this.setupTestD();
  }

  loadOrchestratorData(): void {
    this.orchestratorLoading.set(true);
    this.orchestratorError.set(null);
    this.orchestratorData.set(null);

    this.orchestrator
      .load(this.orchestratorConfig)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (combined) => {
          this.orchestratorData.set(combined);
          this.orchestratorLoading.set(false);
        },
        error: (error: unknown) => {
          if (error instanceof DashboardDataSourceError) {
            this.orchestratorError.set(`[sourceId: ${error.sourceId}] ${error.message}`);
          } else if (error instanceof Error) {
            this.orchestratorError.set(error.message);
          } else {
            this.orchestratorError.set('Failed to load multi-source data.');
          }
          this.orchestratorLoading.set(false);
        },
      });
  }

  onTestCFiltersChange(values: DashboardFilterValues): void {
    this.testCFilterValues.set(values);
    this.testCFilterChanges$.next(values);
  }

  reloadTestC(): void {
    this.testCFilterChanges$.next(this.testCFilterValues());
  }

  private setupTestC(): void {
    this.testCFilterChanges$
      .pipe(
        switchMap((values) => {
          this.testCLoading.set(true);
          this.testCError.set(null);

          return this.orchestrator.load(this.testCConfig, values);
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (combined) => {
          this.testCData.set(combined);
          this.testCLoading.set(false);
        },
        error: (error: unknown) => {
          if (error instanceof DashboardDataSourceError) {
            this.testCError.set(`[sourceId: ${error.sourceId}] ${error.message}`);
          } else if (error instanceof Error) {
            this.testCError.set(error.message);
          } else {
            this.testCError.set('Failed to load filtered data.');
          }
          this.testCLoading.set(false);
        },
      });

    this.testCFilterChanges$.next(this.testCFilterValues());
  }

  onTestDFiltersChange(values: DashboardFilterValues): void {
    this.testDFilterValues.set(values);
    this.testDFilterChanges$.next(values);
  }

  reloadTestD(): void {
    this.testDFilterChanges$.next(this.testDFilterValues());
  }

  private setupTestD(): void {
    this.testDFilterChanges$
      .pipe(
        switchMap((values) => {
          this.testDLoading.set(true);
          this.testDError.set(null);

          return this.orchestrator.load(this.testDConfig, values).pipe(
            catchError((error: unknown) => {
              if (error instanceof DashboardDataSourceError) {
                this.testDError.set(`[sourceId: ${error.sourceId}] ${error.message}`);
              } else if (error instanceof Error) {
                this.testDError.set(error.message);
              } else {
                this.testDError.set('Failed to load real API data.');
              }
              this.testDLoading.set(false);
              // Keep the outer Subject subscription alive so Retry can emit again.
              return EMPTY;
            }),
          );
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe({
        next: (combined) => {
          this.testDData.set(combined);
          this.testDLoading.set(false);
        },
      });

    this.testDFilterChanges$.next(this.testDFilterValues());
  }
}
