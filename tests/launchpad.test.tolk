import "@acton/emulation/network"
import "@acton/emulation/testing"
import "@acton/testing/expect"
import "@contracts/messages"
import "@wrappers/JettonMinter.gen"
import "@wrappers/utils"
import "test-utils"

get fun `test launchpad: testnet message values deploy and mint`() {
    val admin = testing.treasury("launchpad-admin");
    val recipient = testing.treasury("launchpad-recipient");
    val minter = JettonMinter.fromStorage({
        totalSupply: 0,
        adminAddress: admin.address,
        metadata: buildTestMetadata("launchpad-test"),
        nextAdminAddress: null,
    });
    val deploy = minter.sendDeploy(admin.address, { value: grams("0.05") });
    expect(deploy).toHaveSuccessfulDeploy<TopUpGrams>({ from: admin.address, to: minter.address });
    val minted = minter.sendMint(admin.address, recipient.address, 123, 1, grams("0.08"));
    expect(minted).toHaveSuccessfulTx<MintNewJettons>({ from: admin.address, to: minter.address });
    expect(minter.getTotalSupply()).toEqual(123);
    expect(userWallet(minter, recipient.address).getJettonBalance()).toEqual(123);
}
