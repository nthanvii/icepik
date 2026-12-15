// Change the version whenever the text below changes: everyone is asked to
// agree again. The accepted version is kept in localStorage only.
export const POLICY_VERSION = "2026-12-15";

// Plain-language terms and privacy notice, shown before anything else loads.
// The owner approved this text on 28 November 2026, the profile picture's
// part of "What this device keeps" on 14 December 2026, and the choice for
// keeping messages on 15 December 2026.
export function PolicyText() {
  return (
    <div className="policy">
      <h3>Terms of use</h3>
      <ul>
        <li>
          Sightings come from other people. They can be wrong, late or false. Use your own
          judgment, and don’t put yourself at risk to report or check one.
        </li>
        <li>Only report what you saw yourself.</li>
        <li>
          Don’t include names, home addresses or anything else that identifies a person.
          Descriptions are public and nobody checks them before they appear.
        </li>
        <li>
          Don’t post false reports, threats, or anything that encourages anyone to interfere
          with, threaten or hurt another person, including officers.
        </li>
        <li>
          If you save your account, keep your password and recovery key to yourself. Anyone who has
          them can use or reset your account.
        </li>
        <li>
          The Know Your Rights links are general information, not legal advice. ICEPik is
          provided as is and may change or stop at any time.
        </li>
      </ul>

      <h3>Privacy</h3>
      <ul>
        <li>
          <strong>No name, email or phone number.</strong> ICEPik creates an anonymous account on
          this device. If you save it, you choose a username and password.
        </li>
        <li>
          <strong>Recovery key.</strong> When you save your account, ICEPik shows you a recovery key
          once. With no email, it’s the only way to reset a forgotten password: anyone who has your
          username and key can set a new password, which signs your other devices out within about
          an hour. Each key works once, and a reset gives you a new one. You can also make a new one
          in Settings if you think someone saw yours; the old one then stops working. We keep only a
          scrambled form of the key (a hash), so we can’t show it to you again. Write it down or keep
          it in a password manager, not on this device. If you lose both your password and your key,
          the account can’t be recovered.
        </li>
        <li>
          <strong>Sightings are public</strong> while they’re on the map: at least 4 hours, more
          if people confirm them. Their location is rounded to about 100 meters.
        </li>
        <li>
          <strong>Nobody else can see who posted or confirmed a sighting.</strong> That link is
          deleted within an hour after the sighting leaves the map. We keep the sighting itself,
          without the link, to measure how accurate reports are.
        </li>
        <li>
          <strong>Your location stays on this device</strong>, except when you confirm or dispute a
          sighting. Then ICEPik sends it once, to check you’re within 1 km, and doesn’t store it.
        </li>
        <li>
          <strong>The blue dot.</strong> When you first open the map, ICEPik asks your browser for
          your location, to show where you are and center the map there. Centering loads the map
          images for that area, which CARTO sees (see below). You can say no and the map still
          works.
        </li>
        <li>
          <strong>What our providers see.</strong> Supabase (our database) and Vercel (our
          website host) see your IP address when you connect. Supabase keeps request logs with
          your IP address and a rough location worked out from it for about a day, and backups
          for up to 7 days. CARTO, which provides the map images, and its delivery network,
          Fastly, see your IP address and which area of the map you view. Fastly keeps full IP
          addresses for up to 2 business days, or longer for errors or traffic it flags as
          suspicious. CARTO shortens IP addresses before saving them and keeps those logs for
          30 days. Cloudflare&apos;s security check sees your IP address and browser when your
          account is created, and whenever you open Log in, Save account, Forgot password or Make a
          new recovery key, or, for a saved account, Delete my account. For each signed-in
          session, Supabase also keeps the IP address and browser it last used (updated about
          every hour while ICEPik is open), until that session signs out or the account is
          deleted. Logging in to another account on this device can leave the earlier session
          behind.
        </li>
        <li>
          <strong>We can’t promise complete anonymity.</strong> A subpoena or warrant can
          require these providers to hand over the logs they hold.
        </li>
        <li>
          <strong>Alerts are optional and off until you turn them on.</strong> Before you can, Settings
          shows a warning about what they reveal and asks you to confirm you understand it. Without
          alerts, none of what follows applies.
        </li>
        <li>
          <strong>What our server keeps for alerts.</strong> A list of map squares, each about 2.2 km
          (1.4 miles) across, around the places you choose (up to 5), and the address your phone&apos;s
          push service (Apple, Google, Mozilla or Microsoft) gives us to reach it. It keeps no
          account, username or exact place, and it can&apos;t tell where in a square a place is. Your
          places stay on this device, but the list shows which square each one is in. Anyone who gets
          it, for example through a data breach or a legal demand, could see which areas this phone
          gets alerts for, and with the push company&apos;s records, whose phone it is. Cloudflare&apos;s
          security check sees your IP address and browser when you open the Alerts screen to turn them on.
        </li>
        <li>
          <strong>What push companies see.</strong> The push company knows which phone, and usually
          which account, each alert goes to. It can&apos;t read the alerts, but it sees when they
          arrive. Sightings on the map are public, so the times of your alerts can be matched with
          them to show roughly which areas you get alerts for.
        </li>
        <li>
          <strong>What a locked phone shows.</strong> Every alert appears on the lock screen. By
          default it names the kind of sighting and says it is near one of your places, with no
          place name and no distance. If you switch on &ldquo;Show place and distance in alerts&rdquo;,
          anyone who sees your phone, even locked, can read your place&apos;s name and how far away
          the sighting was. Anyone who sees your phone can also see that you use ICEPik and when
          alerts arrived.
        </li>
        <li>
          <strong>Alerts near where you last opened ICEPik</strong> is a separate choice with its own
          warning. When it&apos;s on, each time you open ICEPik the squares around where you are
          replace the last ones on the server, so over time the push company could learn roughly where
          you tend to open the app. ICEPik doesn&apos;t ask for your location just for this: it uses it
          only if you already allowed it.
        </li>
        <li>
          <strong>Alerts can come from a little farther than you choose.</strong> The server picks
          who gets an alert by square, so some alerts come from up to about 4 miles away when you
          choose 1 mile (about 6 at 2 miles and 9 at 5). Your phone shows each alert it receives. The
          in-app notice for sightings near you while ICEPik is open sends nothing anywhere.
        </li>
        <li>
          <strong>How alerts end.</strong> Turning alerts off, &ldquo;Clear this device&rdquo; and
          deleting your account each ask the server to delete the list, then remove it from your phone.
          If your phone is offline, the server still deletes the list about 30 days after you last
          opened ICEPik, and alerts stop by then. Opening ICEPik while alerts are on renews the 30 days.
        </li>
        <li>No ads, analytics or tracking.</li>
        <li>
          <strong>What this device keeps.</strong> Your sign-in, your home, work and other saved
          places, your answer about location, your choices for the moving background and for
          keeping messages until you close them, your alert settings, whether you finished the
          setup, the emoji you picked as your profile picture (if you picked one), and which version
          of these terms you agreed to. Saved places and these choices are never sent to us.
        </li>
        <li>
          <strong>Your profile picture.</strong> Without a saved account it is a plain outline. With
          one, it is a pattern this device makes from your account&rsquo;s random id, never from your
          username. The pattern isn&rsquo;t stored or sent anywhere, and it can&rsquo;t be turned back
          into the id.
        </li>
        <li>
          You can delete your account in Settings; a saved account asks for its password first.
          Your sightings stay on the map until they expire, with no link to you.
          &ldquo;Clear this device&rdquo; turns alerts off, removes saved places, the background
          and message choices and your profile emoji, and signs this device out.
        </li>
      </ul>
    </div>
  );
}
