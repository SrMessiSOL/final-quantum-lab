//! Disposable Edgenet prototype. Never deposit real assets.
//! PDA = ["continuity", initial authority]. Rotation needs both signatures.
//! Layout: seed authority, current authority, remaining SOL budget (LE).
use solana_program::{
    account_info::AccountInfo, entrypoint, entrypoint::ProgramResult,
    instruction::{AccountMeta, Instruction}, program::invoke_signed,
    program_error::ProgramError, pubkey, pubkey::Pubkey, rent::Rent,
    system_instruction, system_program, sysvar::Sysvar,
};

entrypoint!(process);
const SIZE: usize = 72;
const TOKEN: Pubkey = pubkey!("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");

fn process(id: &Pubkey, accounts: &[AccountInfo], data: &[u8]) -> ProgramResult {
    let [vault, signer, rest @ ..] = accounts else {
        return Err(ProgramError::NotEnoughAccountKeys);
    };
    if !signer.is_signer || !vault.is_writable {
        return Err(ProgramError::MissingRequiredSignature);
    }
    if data == [0] {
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
        state[64..].copy_from_slice(&3_000_000u64.to_le_bytes());
        return Ok(());
    }
    if vault.owner != id || vault.data_len() != SIZE {
        return Err(ProgramError::InvalidAccountData);
    }
    let state = vault.try_borrow_data()?;
    if &state[32..64] != signer.key.as_ref() {
        return Err(ProgramError::Custom(1));
    }
    let (key, bump) = Pubkey::find_program_address(&[b"continuity", &state[..32]], id);
    if key != *vault.key { return Err(ProgramError::InvalidSeeds); }
    let seed: [u8; 32] = state[..32].try_into().unwrap();
    let remaining = u64::from_le_bytes(state[64..].try_into().unwrap());
    drop(state);
    match (data, rest) {
        ([1], [next]) => {
            if !next.is_signer || next.key == signer.key {
                return Err(ProgramError::Custom(3));
            }
            vault.try_borrow_mut_data()?[32..64].copy_from_slice(next.key.as_ref());
        }
        ([2, raw @ ..], [to]) if raw.len() == 8 && to.key != vault.key => {
            let amount = u64::from_le_bytes(raw.try_into().unwrap());
            let left = remaining.checked_sub(amount).ok_or(ProgramError::Custom(2))?;
            if amount == 0 || vault.lamports() < Rent::get()?.minimum_balance(SIZE) + amount {
                return Err(ProgramError::InsufficientFunds);
            }
            vault.try_borrow_mut_data()?[64..].copy_from_slice(&left.to_le_bytes());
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
