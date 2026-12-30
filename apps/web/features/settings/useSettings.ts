import type { Room, RoomType } from "@hostaria/shared";
import { useState } from "react";
import { PAGE_SIZES } from "@/components/ui/pager";
import { useCatalogEditor } from "@/features/catalog/useCatalogEditor";
import { useHotelQuery } from "@/features/planning/usePlanningQuery";
import { useSession } from "@/features/session/useSession";
import { useCatalogCreate, useCatalogList, useCatalogRemove, useCatalogUpdate } from "@/lib/crud";
import { paginate } from "@/lib/paginate";
import { useTranslation } from "@/lib/useTranslation";
import {
  byRoomNumber,
  type HotelValues,
  hotelChanges,
  hotelValues,
  parseHotel,
  parseRoom,
  parseRoomType,
  roomTypeValues,
  roomValues,
} from "./settingsForms";
import { roomsCrud, roomTypesCrud, useUpdateHotel } from "./useSettingsQuery";

/** Capa 2 · pantalla de Ajustes: datos del hotel, tipos de habitación y habitaciones. */

export const useSettings = () => {
  const session = useSession();
  const { t } = useTranslation();
  const canEdit = session.canEditSettings;

  const hotel = useHotelQuery();
  const types = useCatalogList(roomTypesCrud);
  const rooms = useCatalogList(roomsCrud);

  // ── Hotel: formulario en la página, sin panel; solo se envía lo que cambió ─────────
  const [hotelDraft, setHotelDraft] = useState<HotelValues | null>(null);
  const [roomPageNumber, setRoomPage] = useState(1);
  const [roomPageSize, setRoomPageSize] = useState<number>(PAGE_SIZES[0]);
  const [hotelTried, setHotelTried] = useState(false);
  const updateHotel = useUpdateHotel();
  const hotelForm = hotelDraft ?? hotelValues(hotel.data);
  const changes = hotelChanges(hotel.data, hotelForm);
  const dirty = Object.keys(changes).length > 0;
  const parsedHotel = dirty ? parseHotel(changes, t) : null;

  const typeList = [...(types.data ?? [])].sort(
    (a, b) => a.sortOrder - b.sortOrder || a.code.localeCompare(b.code),
  );
  const roomList = [...(rooms.data ?? [])].sort(byRoomNumber);
  const roomsPerType = new Map<string, number>();
  for (const room of roomList)
    roomsPerType.set(room.roomTypeId, (roomsPerType.get(room.roomTypeId) ?? 0) + 1);
  const typeById = new Map(typeList.map((type) => [type.id, type]));

  const typeEditor = useCatalogEditor({
    create: useCatalogCreate(roomTypesCrud),
    update: useCatalogUpdate(roomTypesCrud),
    remove: useCatalogRemove(roomTypesCrud),
    toValues: (type: RoomType | null) =>
      roomTypeValues(type, Math.max(0, ...typeList.map((item) => item.sortOrder)) + 10),
    parse: (values) => parseRoomType(values, t),
  });

  const roomEditor = useCatalogEditor({
    create: useCatalogCreate(roomsCrud),
    update: useCatalogUpdate(roomsCrud),
    remove: useCatalogRemove(roomsCrud),
    toValues: (room: Room | null) => roomValues(room, typeList[0]?.id),
    parse: (values) => parseRoom(values, t),
  });

  // De 20 en 20: un hotel de 50 o 200 habitaciones no es una lista sin fin.
  const roomPage = paginate(roomList, roomPageNumber, roomPageSize);
  return {
    canEdit,
    loading: hotel.isPending || types.isPending || rooms.isPending,

    hotel: {
      data: hotel.data,
      values: hotelForm,
      errors: hotelTried && parsedHotel && !parsedHotel.ok ? parsedHotel.errors : {},
      dirty,
      saving: updateHotel.isPending,
      set: (field: keyof HotelValues, value: string) =>
        setHotelDraft({ ...hotelForm, [field]: value }),
      reset: () => {
        setHotelDraft(null);
        setHotelTried(false);
      },
      save: () => {
        setHotelTried(true);
        if (!parsedHotel?.ok) return false;
        updateHotel.mutate(parsedHotel.data, {
          onSuccess: () => {
            setHotelDraft(null);
            setHotelTried(false);
          },
        });
        return true;
      },
    },

    types: typeList.map((type) => ({ ...type, rooms: roomsPerType.get(type.id) ?? 0 })),
    typeEditor,
    typeOptions: typeList.map((type) => ({ value: type.id, label: `${type.code} · ${type.name}` })),

    rooms: roomPage.items.map((room) => ({
      ...room,
      typeLabel: typeById.get(room.roomTypeId)?.code ?? "—",
    })),
    roomPager: {
      ...roomPage,
      onPage: setRoomPage,
      size: roomPageSize,
      onSize: (size: number) => {
        setRoomPageSize(size);
        setRoomPage(1);
      },
    },
    roomEditor,
    totals: {
      rooms: roomList.length,
      active: roomList.filter((room) => room.active).length,
    },
  };
};

export type SettingsState = ReturnType<typeof useSettings>;
