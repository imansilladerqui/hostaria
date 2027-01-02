export type Entry = {
  id: string;
  actorName: string;
  channel: "ui" | "ai" | "cli";
  clientName: string | null;
  action: string;
  detail: Record<string, string>;
  createdAt: string;
};

export const describeEntry = ({ action, detail }: Entry) => {
  switch (action) {
    case "change_name":
      return (
        <>
          Changed name from {detail.from} to <b>{detail.to}</b>
        </>
      );
    case "session.started":
      return "Signed in";
    case "session.failed":
      return "Failed sign-in: wrong password";
    case "password.changed":
      return "Changed the password";
    case "password.reset":
      return "Reset a forgotten password";
    case "admin.removed":
      return (
        <>
          Removed <b>{detail.email}</b> as administrator
        </>
      );
    case "secondFactor.added":
      return "Added a passkey";
    case "secondFactor.removed":
      return "Removed a passkey";
    case "avatar.changed":
      return "Changed the profile photo";
    case "avatar.removed":
      return "Removed the profile photo";
    case "access.revoked":
      return detail.kind === "app" ? "Revoked an application" : "Closed a browser session";
    case "admin.invited":
      return (
        <>
          Invited <b>{detail.email}</b> as administrator
        </>
      );
    case "admin.invitationSent":
      return (
        <>
          Sent the invitation to <b>{detail.email}</b>
        </>
      );
    case "admin.invitationCancelled":
      return (
        <>
          Cancelled the invitation for <b>{detail.email}</b>
        </>
      );
    case "admin.joined":
    case "staff.joined":
      return "Accepted the invitation and set a password";
    case "hotel.created":
      return (
        <>
          Created the hotel <b>{detail.hotel}</b>
        </>
      );
    case "hotel.updated":
      return (
        <>
          Changed the details of <b>{detail.hotel}</b>
        </>
      );
    case "staff.invited":
      return (
        <>
          Added {detail.email} to <b>{detail.hotel}</b>
        </>
      );
    case "staff.invitationSent":
      return (
        <>
          Sent the invitation to {detail.email} again, for <b>{detail.hotel}</b>
        </>
      );
    case "staff.removed":
      return (
        <>
          Removed {detail.email} from <b>{detail.hotel}</b>
        </>
      );
    case "category.created":
      return (
        <>
          Added the category <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "category.updated":
      return (
        <>
          Changed the category <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "category.removed":
      return (
        <>
          Removed the category <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "room.created":
      return (
        <>
          Added room <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "room.updated":
      return (
        <>
          Changed room <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "room.removed":
      return (
        <>
          Removed room <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "price.changed":
      return (
        <>
          Set the price of <b>{detail.item}</b> at {detail.hotel} to {detail.price}
        </>
      );
    case "guest.created":
      return <>Added a guest at {detail.hotel}</>;
    case "guest.updated":
      return <>Changed a guest at {detail.hotel}</>;
    case "guest.removed":
      return <>Removed a guest from {detail.hotel}</>;
    case "booking.created":
      return (
        <>
          Booked <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.updated":
      return (
        <>
          Changed the booking of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.cancelled":
      return (
        <>
          Cancelled the booking of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "records.added":
      return (
        <>
          Added {detail.item} to <b>{detail.hotel}</b>
        </>
      );
    case "booking.checkedIn":
      return (
        <>
          Checked in <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.checkedOut":
      return (
        <>
          Checked out <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "charge.added":
      return (
        <>
          Added a charge of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "charge.removed":
      return (
        <>
          Removed a charge of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "payment.added":
      return (
        <>
          Recorded a payment of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "payment.removed":
      return (
        <>
          Removed a payment of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.noShow":
      return (
        <>
          Marked as no-show <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.extended":
      return (
        <>
          Extended the stay of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.reopened":
      return (
        <>
          Took back a step of the booking of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.shortened":
      return (
        <>
          Ended early the stay of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "refund.added":
      return (
        <>
          Recorded a refund of <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "booking.moved":
      return (
        <>
          Changed the room to <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "checkin.configured":
      return (
        <>
          Changed the online check-in settings of <b>{detail.hotel}</b>
        </>
      );
    case "checkin.keyCreated":
      return (
        <>
          Created the API key <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "checkin.keyRemoved":
      return (
        <>
          Removed the API key <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "checkin.linkShared":
      return (
        <>
          Shared a check-in link for <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "document.saved":
      return (
        <>
          Saved the document <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "document.removed":
      return (
        <>
          Removed the document <b>{detail.item}</b> at {detail.hotel}
        </>
      );
    case "ai.switched":
      return (
        <>
          Turned the AI of {detail.hotel} <b>{detail.item}</b>
        </>
      );
    case "ai.limitChanged":
      return (
        <>
          Set the monthly AI limit of {detail.hotel} to <b>{detail.item}</b>
        </>
      );
    default:
      return action;
  }
};
