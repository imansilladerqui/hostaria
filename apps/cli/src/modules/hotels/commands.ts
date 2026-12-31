import { api } from "../../kernel/api.js";
import { CliError } from "../../kernel/auth.js";
import { clean, confirm } from "../../kernel/prompt.js";

export const HOTELS_USAGE = `  hotels                     your hotels
  hotels team <id>           who works at a hotel
  hotels invite <id> <email> "Name" <manager|reception>
                             add someone to the team`;

type Hotel = { id: string; name: string; city: string; role: string | null };
type Team = { name: string; team: { name: string; email: string; role: string }[] };

/** Returns false if the command is not one of this module's. */
export const hotelsCommand = async ([command, action, id, email, name, role]: string[]) => {
  if (command !== "hotels") return false;
  if (!action) {
    const hotels = await api<Hotel[]>("hotels");
    if (hotels.length === 0) console.log("You are not on any hotel's team");
    for (const hotel of hotels) {
      console.log(`  ${hotel.id}  ${clean(hotel.name)}, ${clean(hotel.city)} (${hotel.role})`);
    }
    return true;
  }
  if (action === "team" && id) {
    const hotel = await api<Team>(`hotels/${encodeURIComponent(id)}`);
    console.log(clean(hotel.name));
    for (const person of hotel.team) {
      console.log(`  ${clean(person.name)} <${clean(person.email)}>  ${person.role}`);
    }
    return true;
  }
  if (action === "invite" && id && email && name && role) {
    const hotel = await api<Team>(`hotels/${encodeURIComponent(id)}`);
    if (!(await confirm(`Add ${clean(email)} to "${clean(hotel.name)}" as ${clean(role)}?`))) {
      console.log("Nothing was changed");
      return true;
    }
    await api(`hotels/${encodeURIComponent(id)}/staff`, "POST", { email, name, role });
    console.log("Added: they will get an email");
    return true;
  }
  throw new CliError(HOTELS_USAGE);
};
