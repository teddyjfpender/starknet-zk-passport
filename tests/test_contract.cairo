use snforge_std::fs::{FileTrait, read_txt};
use snforge_std::{DeclareResultTrait, declare};

use zk_passport_starknet::outer_count_4::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher4,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait4,
};
use zk_passport_starknet::outer_count_5::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher5,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait5,
};
use zk_passport_starknet::outer_count_6::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher6,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait6,
};
use zk_passport_starknet::outer_count_7::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher7,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait7,
};
use zk_passport_starknet::outer_count_8::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher8,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait8,
};
use zk_passport_starknet::outer_count_9::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher9,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait9,
};
use zk_passport_starknet::outer_count_10::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher10,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait10,
};
use zk_passport_starknet::outer_count_11::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher11,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait11,
};
use zk_passport_starknet::outer_count_12::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher12,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait12,
};
use zk_passport_starknet::outer_count_13::honk_verifier::{
    IUltraKeccakZKHonkVerifierLibraryDispatcher as Dispatcher13,
    IUltraKeccakZKHonkVerifierDispatcherTrait as DispatcherTrait13,
};

// To generate calldata for a specific circuit, run:
//   nargo execute --package outer_count_N  (generates witness)
//   bb prove -b target/outer_count_N.json -w target/outer_count_N.gz \
//     -o build/outer_count_N/proof -s ultra_honk --oracle_hash keccak
//   garaga calldata --system ultra_keccak_zk_honk \
//     --vk build/outer_count_N/vk/vk --proof build/outer_count_N/proof \
//     --format snforge --output-path tests
//   mv tests/calldata.txt tests/outer_count_N_calldata.txt

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_4() {
    let class_hash = *declare("OuterCount4Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher4 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_4_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_4 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_5() {
    let class_hash = *declare("OuterCount5Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher5 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_5_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_5 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_6() {
    let class_hash = *declare("OuterCount6Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher6 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_6_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_6 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_7() {
    let class_hash = *declare("OuterCount7Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher7 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_7_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_7 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_8() {
    let class_hash = *declare("OuterCount8Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher8 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_8_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_8 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_9() {
    let class_hash = *declare("OuterCount9Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher9 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_9_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_9 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_10() {
    let class_hash = *declare("OuterCount10Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher10 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_10_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_10 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_11() {
    let class_hash = *declare("OuterCount11Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher11 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_11_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_11 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_12() {
    let class_hash = *declare("OuterCount12Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher12 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_12_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_12 verify failed');
}

#[test]
#[fork(url: "https://starknet-mainnet.g.alchemy.com/starknet/version/rpc/v0_10/API_KEY", block_number: 6900000)]
fn test_verify_outer_count_13() {
    let class_hash = *declare("OuterCount13Verifier").unwrap().contract_class().class_hash;
    let dispatcher = Dispatcher13 { class_hash };
    let calldata = read_txt(@FileTrait::new("tests/outer_count_13_calldata.txt")).span();
    let result = dispatcher.verify_ultra_keccak_zk_honk_proof(calldata);
    assert(result.is_ok(), 'outer_count_13 verify failed');
}
