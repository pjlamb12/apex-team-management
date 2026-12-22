import { Component, inject, effect, OnInit, OnDestroy } from '@angular/core';
import { RouterModule } from '@angular/router';
import { ThemeService } from '@apex-team/client/ui/theme';
import { AuthService } from './auth/auth.service';
import { SocketService } from '@apex-team/client/data-access/socket';
import { PwaUpdateService } from './core/pwa-update.service';

@Component({
	imports: [RouterModule],
	selector: 'app-root',
	templateUrl: './app.html',
	styleUrl: './app.scss',
})
export class App implements OnInit, OnDestroy {
	protected title = 'frontend';
	private _theme = inject(ThemeService);
	private _auth = inject(AuthService);
	private _socket = inject(SocketService);
	private _pwaUpdate = inject(PwaUpdateService);

	constructor() {
		effect(() => {
			if (this._auth.isAuthenticated()) {
				this._socket.connect();
			} else {
				this._socket.disconnect();
			}
		});
	}

	ngOnInit(): void {
		this._pwaUpdate.init();
	}

	ngOnDestroy(): void {
		this._pwaUpdate.destroy();
	}
}
