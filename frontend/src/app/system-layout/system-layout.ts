import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from '../components/header/header';

@Component({
  imports: [RouterOutlet, Header],
  selector: 'app-system-layout',
  styleUrl: './system-layout.css',
  templateUrl: './system-layout.html',
})
export class SystemLayout {}
