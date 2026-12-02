import { strict as assert } from "node:assert"; import test from "node:test"; import { addMoney,fromMinorUnits,toMinorUnits } from "../money";
test("money uses exact minor units",()=>{assert.equal(toMinorUnits("10.25"),1025);assert.equal(addMoney(toMinorUnits("10.10"),toMinorUnits("0.20")),1030);assert.equal(fromMinorUnits(1030),10.3);});
test("money rejects excess precision",()=>{assert.throws(()=>toMinorUnits("10.125"));});
