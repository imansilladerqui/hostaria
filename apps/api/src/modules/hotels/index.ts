/** The module interface: the only thing other code may import. */
export { type RecordsInput, recordsSchema } from "./booking.js";
export { HotelsModule } from "./hotels.module.js";
export { HotelsService } from "./hotels.service.js";
export { type Added, RecordsService } from "./records.service.js";
export { type Stay, StaysService } from "./stays.service.js";
