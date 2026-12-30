-- =====================================================================
-- ICEPik migration, January 2027: the moderation site. NOT FINISHED YET:
-- don't run it on a real project.
--
-- So far it holds only the check of a passkey's signature. Nothing calls it.
--
-- It is one transaction (if any statement fails, nothing changes) and safe
-- to run more than once. The last lines should all say true.
-- =====================================================================

begin;

-- Private: the API doesn't reach this schema, and nobody but the owner has
-- rights on it.
create schema if not exists moderation;
revoke all on schema moderation from public, anon, authenticated, service_role;


-- ---------------------------------------------------------------------
-- The check of a passkey's signature
-- ---------------------------------------------------------------------

-- Bytes as one whole number, the first byte being the highest.
create or replace function moderation.bytes_to_number(p_bytes bytea)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  total numeric := 0;
begin
  for i in 0 .. octet_length(p_bytes) - 1 loop
    total := total * 256 + get_byte(p_bytes, i);
  end loop;
  return total;
end;
$$;

revoke execute on function moderation.bytes_to_number(bytea) from public, anon, authenticated, service_role;

-- Did the owner of this public key sign exactly this message? ECDSA on the
-- curve P-256 with SHA-256, which passkeys call ES256 (FIPS 186-5, 6.4.2).
--
--   p_key        65 bytes: 04, then x and y with 32 bytes each
--   p_message    what was signed. For a passkey: its authenticatorData,
--                then the SHA-256 of its clientDataJSON
--   p_signature  r and s in DER, as passkeys send them
--
-- Always true or false: anything damaged, missing or too long is false, never
-- null and never an error. Everything it sees is public, so it doesn't matter
-- that it takes longer for some signatures than for others.
--
-- The whole numbers are "numeric", which Postgres multiplies and divides
-- exactly with % and div(). "/" would round, so it isn't used. After % a
-- number can be negative. That is fine: it still stands for the same number
-- on the curve.
create or replace function moderation.signature_is_right(p_key bytea, p_message bytea, p_signature bytea)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  -- The curve y² = x³ - 3x + b over the numbers up to p. Its point g, added
  -- to itself n times, gives nothing.
  p constant numeric := 115792089210356248762697446949407573530086143415290314195533631308867097853951;
  n constant numeric := 115792089210356248762697446949407573529996955224135760342422259061068512044369;
  b constant numeric := 41058363725152142129326129780047268409114441015993725554835256314039467401291;
  gx constant numeric := 48439561293906451759052585252797914202762949526041747995844080717082404635286;
  gy constant numeric := 36134250956749795798585127919587881956611106672985015071877198253568414405109;
  key_x numeric;
  key_y numeric;
  -- The signature: r and s, read one after the other.
  size int := octet_length(p_signature);
  place int := 2;
  length int;
  part numeric;
  r numeric;
  s numeric;
  -- For 1/s.
  rest numeric;
  other numeric;
  factor numeric;
  other_factor numeric;
  quotient numeric;
  -- How often to add g and the key, as 256 zeros and ones each.
  times numeric;
  bits text[] := array['', ''];
  add_x numeric;
  add_y numeric;
  -- The sum so far: the point (x / z², y / z³), or nothing while z = 0.
  x numeric := 0;
  y numeric := 0;
  z numeric := 0;
  -- In between.
  dx numeric;
  dy numeric;
  t numeric;
  u numeric;
  v numeric;
begin
  if p_key is null or p_message is null or p_signature is null then
    return false;
  end if;

  -- The key has to be a point of the curve. With any other, signatures can be
  -- made up without knowing a secret.
  if octet_length(p_key) <> 65 then
    return false;
  end if;
  if get_byte(p_key, 0) <> 4 then
    return false;
  end if;
  key_x := moderation.bytes_to_number(substr(p_key, 2, 32));
  key_y := moderation.bytes_to_number(substr(p_key, 34, 32));
  if key_x >= p or key_y >= p then
    return false;
  end if;
  if (key_y * key_y - key_x * key_x % p * key_x + 3 * key_x - b) % p <> 0 then
    return false;
  end if;

  -- 30, the length of the rest, and then twice: 02, a length, a number. Only
  -- the one shortest way to write it counts, and nothing may follow.
  if size < 8 or size > 72 then
    return false;
  end if;
  if get_byte(p_signature, 0) <> 48 or get_byte(p_signature, 1) <> size - 2 then
    return false;
  end if;
  for turn in 1 .. 2 loop
    if place + 3 > size then
      return false;
    end if;
    length := get_byte(p_signature, place + 1);
    if get_byte(p_signature, place) <> 2 or length < 1 or length > 33 or place + 2 + length > size then
      return false;
    end if;
    -- From 128 on, the first byte would mean a negative number. Then, and only
    -- then, a zero stands before it.
    if get_byte(p_signature, place + 2) > 127 then
      return false;
    end if;
    if length > 1 and get_byte(p_signature, place + 2) = 0 then
      if get_byte(p_signature, place + 3) < 128 then
        return false;
      end if;
    end if;
    part := moderation.bytes_to_number(substr(p_signature, place + 3, length));
    if part < 1 or part >= n then
      return false;
    end if;
    if turn = 1 then
      r := part;
    else
      s := part;
    end if;
    place := place + 2 + length;
  end loop;
  if place <> size then
    return false;
  end if;

  -- factor = 1/s, with Euclid's algorithm. n is prime, so there always is one.
  rest := n;
  other := s;
  factor := 0;
  other_factor := 1;
  while other <> 0 loop
    quotient := div(rest, other);
    t := rest - quotient * other;
    rest := other;
    other := t;
    t := factor - quotient * other_factor;
    factor := other_factor;
    other_factor := t;
  end loop;

  -- g is added hash/s times, and the key r/s times.
  for turn in 1 .. 2 loop
    times := case turn when 1 then moderation.bytes_to_number(sha256(p_message)) % n else r end;
    times := (times * factor % n + n) % n;
    for piece in 1 .. 8 loop
      bits[turn] := (times % 4294967296)::bigint::bit(32)::text || bits[turn];
      times := div(times, 4294967296);
    end loop;
  end loop;

  -- From the highest bit to the lowest: double the sum, then add g and the
  -- key where their bit is 1.
  for i in 1 .. 256 loop
    for step in 0 .. 2 loop
      if step > 0 then
        continue when substr(bits[step], i, 1) = '0';
        if step = 1 then
          add_x := gx;
          add_y := gy;
        else
          add_x := key_x;
          add_y := key_y;
        end if;
        if z = 0 then
          x := add_x;
          y := add_y;
          z := 1;
          continue;
        end if;
        t := z * z % p;
        dx := (add_x * t - x) % p;
        dy := (t * z % p * add_y - y) % p;
        if dx <> 0 then
          -- Two different points.
          t := dx * dx % p;
          u := t * dx % p;
          v := x * t % p;
          x := (dy * dy - u - 2 * v) % p;
          y := (dy * (v - x) - y * u) % p;
          z := z * dx % p;
          continue;
        elsif dy <> 0 then
          -- A point and its opposite: nothing is left.
          z := 0;
          continue;
        end if;
        -- Twice the same point: it is doubled, as below.
      end if;
      continue when z = 0;
      t := z * z % p;
      u := y * y % p;
      v := x * u % p;
      dx := 3 * (x - t) * (x + t) % p;
      z := 2 * y * z % p;
      x := (dx * dx - 8 * v) % p;
      y := (dx * (4 * v - x) - 8 * u * u) % p;
    end loop;
  end loop;

  -- The signature is right if the x of the sum is r. That x goes up to p, which
  -- is a little more than n, so r can stand for r + n too.
  if z = 0 then
    return false;
  end if;
  t := z * z % p;
  return (x - r * t) % p = 0 or (r + n < p and (x - (r + n) * t) % p = 0);
end;
$$;

revoke execute on function moderation.signature_is_right(bytea, bytea, bytea) from public, anon, authenticated, service_role;

commit;

-- All of these should say true.
select
  not exists (
    select 1 from unnest(array['anon', 'authenticated', 'service_role']) as visitor
    where has_schema_privilege(visitor, 'moderation', 'usage, create')
  ) and not exists (
    select 1 from pg_proc f, unnest(array['anon', 'authenticated', 'service_role']) as visitor
    where f.pronamespace = 'moderation'::regnamespace and has_function_privilege(visitor, f.oid, 'execute')
  ) as only_you_can_use_it,
  -- The example "sample" of RFC 6979, A.2.5.
  moderation.signature_is_right(
    '\x0460fed4ba255a9d31c961eb74c6356d68c049b8923b61fa6ce669622e60f29fb67903fe1008b8bc99a41ae9e95628bc64f2f1b20c2d7e9f5177a3c294d4462299',
    'sample',
    '\x3046022100efd48b2aacb6a8fd1140dd9cd45e81d69d2c877b56aaf991c34d0ea84eaf3716022100f7cb1c942d657c41d436c7a1b6e29f65f3e900dbb9aff4064dc4ab2f843acda8'
  ) as passkey_check_works;
