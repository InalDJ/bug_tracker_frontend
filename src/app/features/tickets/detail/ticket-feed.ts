import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';

import { splitLinks } from '@shared/format/links';
import { AttachmentList } from '@shared/ui/attachment-list/attachment-list';
import { UserAvatar } from '@shared/ui/user-avatar/user-avatar';

import { FeedFilter, FeedItem, filterFeed } from './feed';

@Component({
  selector: 'hd-ticket-feed',
  imports: [AttachmentList, DatePipe, MatButtonToggleModule, MatIconModule, UserAvatar],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './ticket-feed.html',
  styleUrl: './ticket-feed.scss',
})
export class TicketFeed {
  readonly items = input.required<FeedItem[]>();
  readonly attachmentDeleted = output<number>();

  protected readonly filter = signal<FeedFilter>('all');
  protected readonly visible = computed(() => filterFeed(this.items(), this.filter()));
  protected readonly splitLinks = splitLinks;
}
