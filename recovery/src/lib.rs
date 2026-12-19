//! Disposable Edgenet prototype. Never deposit real assets.
//! Layout: seed, current signer, SOL budget, three guardians, request ID,
//! candidate, approval bitmap, request start slot, quorum slot.
use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction}, program::invoke_signed,
    program_error::ProgramError, pubkey, pubkey::Pubkey, rent::Rent,
    system_instruction, system_program, sysvar::Sysvar,
};

entrypoint!(process);
const SIZE: usize = 225;
const TOKEN: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

fn process(id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let [vault, signer, rest @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !signer.is_signer || !vault.is_writable {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data.len() == 97 && data[0] == 0 {
        for (i, g) in data[1..].chunks_exact(32).enumerate() {
            if g == signer.key.as_ref() || g == [0;32] || data[1..1+i*32].chunks_exact(32).any(|x| x == g) {
                return Err(ProgramError::InvalidArgument);
            }
        }
        let [sys] = rest else { return Err(ProgramError::NotEnoughAccountKeys) };
        let (key, bump) = Pubkey::find_program_address(&[b"continuity", signer.key.as_ref()], id);
        if key != *vault.key || !system_program::check_id(sys.key) {
            return Err(ProgramError::InvalidArgument);
        }
        invoke_signed(&system_instruction::create_account(
            signer.key, vault.key, Rent::get()?.minimum_balance(SIZE), SIZE as u64, id),
            &[signer.clone(), vault.clone(), sys.clone()],
            &[&[b"continuity", signer.key.as_ref(), &[bump]]])?;
        let mut state = vault.try_borrow_mut_data()?;
        state[..32].copy_from_slice(signer.key.as_ref());
        state[32..64].copy_from_slice(signer.key.as_ref());
        state[72..168].copy_from_slice(&data[1..]);
        state[64..72].copy_from_slice(&3_000_000u64.to_le_bytes());
        return Ok(());
    }
    if vault.owner != id || vault.data_len() != SIZE {
        return Err(ProgramError::InvalidAccountData);
    }

    let mut state = vault.try_borrow_mut_data()?;
    let (key, bump) = Pubkey::find_program_address(&[b"continuity", &state[..32]], id);
    if key != *vault.key { return Err(ProgramError::InvalidSeeds); }
    let seed: [u8; 32] = state[..32].try_into().unwrap();
    let remaining = read(&state[64..72]);
    let owner = &state[32..64] == signer.key.as_ref();
    if let [op @ 4..=7, payload @ ..] = data {
        if payload.len() != 40 || !rest.is_empty() { return Err(ProgramError::InvalidInstructionData); }
        let now = solana_program::clock::Clock::get()?.slot;
        let id = read(&payload[..8]);
        let current = read(&state[168..176]);
        let target = &payload[8..];
        let active = state[208] != 0;
        let quorum = read(&state[217..225]);
        let start = if quorum == 0 { read(&state[209..217]) } else { quorum };
        let expired = now.saturating_sub(start) >= 120;
        let guardians = state[72..168].chunks_exact(32);
        let vote = guardians.clone().position(|x| x == signer.key.as_ref());
        if *op == 4 {
            let i = vote.ok_or(ProgramError::Custom(4))?;
            if active && !expired { return Err(ProgramError::Custom(5)); }
            if current.checked_add(1) != Some(id) || target == &state[32..64] ||
                target == [0;32] || guardians.clone().any(|g| g == target) {
                return Err(ProgramError::Custom(6));
            }
            state[168..208].copy_from_slice(payload);
            state[208] = 1 << i;
            state[209..217].copy_from_slice(&now.to_le_bytes());
            state[217..225].fill(0);
            return Ok(());
        }
        if !active || current != id || target != &state[176..208] { return Err(ProgramError::Custom(6)); }
        if expired { return Err(ProgramError::Custom(7)); }
        match op {
            5 => {
                let bit = 1u8 << vote.ok_or(ProgramError::Custom(4))?;
                if state[208] & bit != 0 { return Err(ProgramError::Custom(8)); }
                state[208] |= bit;
                if quorum == 0 && state[208].count_ones() >= 2 {
                    state[217..225].copy_from_slice(&now.to_le_bytes());
                }
                return Ok(());
            }
            6 => {
                if !owner { return Err(ProgramError::Custom(1)); }
            }
            7 => {
                if target != signer.key.as_ref() { return Err(ProgramError::Custom(9)); }
                if state[208].count_ones() < 2 { return Err(ProgramError::Custom(10)); }
                if now.saturating_sub(quorum) < 40 { return Err(ProgramError::Custom(11)); }
                state[32..64].copy_from_slice(target);
            }
            _ => return Err(ProgramError::InvalidInstructionData),
        }
        state[176..].fill(0);
        return Ok(());
    }
    if !owner { return Err(ProgramError::Custom(1)); }
    drop(state);
    match (data, rest) {
        ([2, raw @ ..], [to]) if raw.len() == 8 && to.key != vault.key => {
            let amount = u64::from_le_bytes(raw.try_into().unwrap());
            let left = remaining.checked_sub(amount).ok_or(ProgramError::Custom(2))?;
            if amount == 0 || vault.lamports() < Rent::get()?.minimum_balance(SIZE) + amount {
                return Err(ProgramError::InsufficientFunds);
            }
            vault.try_borrow_mut_data()?[64..72].copy_from_slice(&left.to_le_bytes());
            **vault.try_borrow_mut_lamports()? -= amount;
            **to.try_borrow_mut_lamports()? += amount;
        }
        // Fixed demo payment of one base unit, independent of the SOL budget.
        ([3], [src, dst, token]) if *token.key == TOKEN && src.key != dst.key => {
            let ix = Instruction {
                program_id: TOKEN,
                accounts: vec![AccountMeta::new(*src.key, false), AccountMeta::new(*dst.key, false),
                               AccountMeta::new_readonly(*vault.key, true)],
                data: vec![3,1,0,0,0,0,0,0,0],
            };
            invoke_signed(&ix, &[src.clone(), dst.clone(), vault.clone(), token.clone()],
                &[&[b"continuity", &seed, &[bump]]])?;
        }
        _ => return Err(ProgramError::InvalidInstructionData),
    }
    Ok(())
}

fn read(bytes: &[u8]) -> u64 {
    u64::from_le_bytes(bytes.try_into().unwrap())
}
