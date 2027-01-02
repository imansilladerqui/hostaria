import { Injectable } from "@nestjs/common";

export type Found = { found: { title: string; text: string }[]; titles: string[] };

/**
 * What a hotel lets its guests know. Whoever keeps the documents registers here, so the guest chat
 * can ask without knowing who that is. Only what is marked for guests comes back.
 */
@Injectable()
export class GuestKnowledge {
  private find: ((hotelId: string, query: string) => Promise<Found>) | undefined;

  answerWith(find: (hotelId: string, query: string) => Promise<Found>) {
    this.find = find;
  }

  async search(hotelId: string, query: string): Promise<Found> {
    return (await this.find?.(hotelId, query)) ?? { found: [], titles: [] };
  }
}
