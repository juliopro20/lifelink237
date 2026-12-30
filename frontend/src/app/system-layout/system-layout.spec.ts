import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { SystemLayout } from './system-layout';

describe('SystemLayout', () => {
  let component: SystemLayout;
  let fixture: ComponentFixture<SystemLayout>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [SystemLayout],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    fixture = TestBed.createComponent(SystemLayout);
    component = fixture.componentInstance;
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
