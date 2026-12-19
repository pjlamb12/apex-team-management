import { TestBed } from '@angular/core/testing';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { provideHttpClient } from '@angular/common/http';
import { RuntimeConfigLoaderService } from 'runtime-config-loader';
import { OfflineStorageService, NetworkStatusService } from '@apex-team/client/data-access/offline';
import { SeasonsService } from './seasons.service';
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';

describe('SeasonsService', () => {
  let service: SeasonsService;
  let httpMock: HttpTestingController;
  let mockOfflineStorage: any;

  beforeEach(() => {
    mockOfflineStorage = {
      STORES: { SEASONS: 'seasons' },
      save: vi.fn(),
      saveAll: vi.fn(),
      remove: vi.fn(),
      getAll: vi.fn().mockResolvedValue([]),
      getById: vi.fn().mockResolvedValue(null),
    };

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        SeasonsService,
        {
          provide: RuntimeConfigLoaderService,
          useValue: { getConfigObjectKey: () => 'http://localhost:3000/api' },
        },
        { provide: OfflineStorageService, useValue: mockOfflineStorage },
        { provide: NetworkStatusService, useValue: { isOnline: () => true } },
      ],
    });

    service = TestBed.inject(SeasonsService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('updates seasons signal, selectedSeasonId, and seasonsVersion immediately on create', () => {
    expect(service.seasonsVersion()).toBe(0);

    service.create('t1', { name: 'Spring 2026', isActive: true }).subscribe();

    const req = httpMock.expectOne('http://localhost:3000/api/teams/t1/seasons');
    expect(req.request.method).toBe('POST');
    req.flush({ id: 's1', teamId: 't1', name: 'Spring 2026', isActive: true });

    expect(service.seasons().map((s) => s.id)).toEqual(['s1']);
    expect(service.selectedSeasonId()).toBe('s1');
    expect(service.seasonsVersion()).toBe(1);
  });

  it('deactivates existing seasons when creating a new active season and removes properly', () => {
    service.seasons.set([{ id: 's1', teamId: 't1', name: 'Fall 2025', isActive: true } as any]);
    service.selectedSeasonId.set('s1');

    service.create('t1', { name: 'Spring 2026', isActive: true }).subscribe();
    httpMock
      .expectOne('http://localhost:3000/api/teams/t1/seasons')
      .flush({ id: 's2', teamId: 't1', name: 'Spring 2026', isActive: true });

    expect(service.seasons().find((s) => s.id === 's1')?.isActive).toBe(false);
    expect(service.seasons().find((s) => s.id === 's2')?.isActive).toBe(true);
    expect(service.selectedSeasonId()).toBe('s2');
    expect(service.seasonsVersion()).toBe(1);

    service.remove('s2').subscribe();
    httpMock.expectOne('http://localhost:3000/api/seasons/s2').flush(null);

    expect(service.seasons().map((s) => s.id)).toEqual(['s1']);
    expect(service.selectedSeasonId()).toBe('s1');
    expect(service.seasonsVersion()).toBe(2);
  });
});
